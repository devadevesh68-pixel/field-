import { getAuth } from "@clerk/express";
import {
  and,
  count,
  desc,
  eq,
  ilike,
  or,
  sql,
} from "drizzle-orm";
import { Router, type IRouter, type Request, type Response } from "express";
import { randomUUID } from "node:crypto";
import {
  GenerateAdvisoryBody,
  ListAdvisoriesQueryParams,
  SyncProfileBody,
} from "@workspace/api-zod";
import { advisoriesTable, db, profilesTable } from "@workspace/db";
import { z } from "zod";
import { GoogleGenAI } from "@google/genai";

const router: IRouter = Router();

const AdvisoryOutputSchema = z.object({
  title: z.string(),
  summary: z.string(),
  severity: z.enum(["low", "medium", "high", "critical"]),
  diagnosis: z.object({
    possibleIssue: z.string(),
    confidenceScore: z.number().min(0).max(1),
    keyIdentifiers: z.array(z.string()),
  }),
  actionPlan: z.array(
    z.object({
      step: z.number(),
      timeframe: z.string(),
      action: z.string(),
      category: z.string(),
    }),
  ),
  fertilizerSchedule: z.object({
    recommendedFormula: z.string(),
    dosagePerAcre: z.string(),
    applicationMethod: z.string(),
  }),
  irrigationAdvice: z.object({
    frequency: z.string(),
    waterVolumeM3PerAcre: z.number().nonnegative(),
  }),
});

type AuthedRequest = Request & { userId?: string };

function requireAuth(req: AuthedRequest, res: Response): string | undefined {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to use your field desk." });
    return undefined;
  }
  req.userId = userId;
  return userId;
}

function toNumber(value: string | number | null | undefined): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

function toAdvisory(row: typeof advisoriesTable.$inferSelect) {
  const payload = row.recommendationPayload;
  return {
    id: row.id,
    cropType: row.cropType,
    growthStage: row.growthStage,
    category: row.category,
    fieldParameters: row.fieldParameters,
    severity: row.severity,
    title: String(payload.title),
    summary: String(payload.summary),
    diagnosis: payload.diagnosis,
    actionPlan: payload.actionPlan,
    fertilizerSchedule: payload.fertilizerSchedule,
    irrigationAdvice: payload.irrigationAdvice,
    createdAt: row.createdAt,
  };
}

function sendValidationError(res: Response, error: z.ZodError) {
  res.status(400).json({ error: error.issues[0]?.message ?? "Invalid request." });
}

const advisoryModels = [
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash-001",
  "gemini-2.0-flash",
] as const;

function parseModelJson(text: string | undefined) {
  const cleaned = (text ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  return AdvisoryOutputSchema.parse(JSON.parse(cleaned));
}

function isUnavailableModelError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("NOT_FOUND") || message.includes("no longer available");
}

function isQuotaError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("RESOURCE_EXHAUSTED") || message.includes("quota");
}

function createTemporaryFieldPlan(input: z.infer<typeof GenerateAdvisoryBody>) {
  const concern =
    input.primaryCategory === "disease_pest"
      ? "a possible disease or pest issue"
      : input.primaryCategory === "nutrient_deficiency"
        ? "a possible nutrient or root-zone issue"
        : input.primaryCategory === "irrigation_plan"
          ? "an irrigation or soil-moisture issue"
          : "a crop-health issue that needs closer observation";

  return {
    title: `${input.cropType} field note saved`,
    summary: `Your observation was saved, but the AI advisory engine is temporarily unavailable because its usage quota has been reached. Review ${concern} with a local agronomist or extension specialist before applying treatment.`,
    severity: "medium" as const,
    diagnosis: {
      possibleIssue: "Needs follow-up observation",
      confidenceScore: 0.15,
      keyIdentifiers: [
        "AI analysis is temporarily unavailable",
        `Observed symptoms: ${input.observedSymptoms}`,
        "Confirm the pattern on several plants and check whether it is spreading",
      ],
    },
    actionPlan: [
      {
        step: 1,
        timeframe: "Today",
        action: "Photograph affected leaves and inspect both sides of several plants for pests, lesions, and changes in new growth.",
        category: "observe",
      },
      {
        step: 2,
        timeframe: "Within 48 hours",
        action: "Check soil moisture and review recent irrigation, weather, fertilizer, and spray records before changing inputs.",
        category: "verify",
      },
      {
        step: 3,
        timeframe: "Before treatment",
        action: "Ask a local extension specialist or crop advisor to confirm the cause before applying fertilizer or crop protection products.",
        category: "confirm",
      },
    ],
    fertilizerSchedule: {
      recommendedFormula: "Do not apply until diagnosis is confirmed",
      dosagePerAcre: "Not applicable",
      applicationMethod: "Hold treatment",
    },
    irrigationAdvice: {
      frequency: "Maintain the normal schedule; avoid corrective overwatering",
      waterVolumeM3PerAcre: 0,
    },
  };
}

router.post("/v1/auth/sync-profile", async (req: AuthedRequest, res) => {
  const userId = requireAuth(req, res);
  if (!userId) return;

  const parsed = SyncProfileBody.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  const [profile] = await db
    .insert(profilesTable)
    .values({
      id: userId,
      fullName: parsed.data.fullName,
      farmName: parsed.data.farmName,
      locationRegion: parsed.data.locationRegion,
      primarySoilType: parsed.data.primarySoilType,
      totalAcreage: String(parsed.data.totalAcreage),
    })
    .onConflictDoUpdate({
      target: profilesTable.id,
      set: {
        fullName: parsed.data.fullName,
        farmName: parsed.data.farmName,
        locationRegion: parsed.data.locationRegion,
        primarySoilType: parsed.data.primarySoilType,
        totalAcreage: String(parsed.data.totalAcreage),
      },
    })
    .returning();

  res.json({
    id: profile.id,
    fullName: profile.fullName,
    farmName: profile.farmName,
    locationRegion: profile.locationRegion,
    primarySoilType: profile.primarySoilType,
    totalAcreage: toNumber(profile.totalAcreage),
    createdAt: profile.createdAt,
  });
});

router.get("/v1/advisories", async (req: AuthedRequest, res) => {
  const userId = requireAuth(req, res);
  if (!userId) return;

  const parsed = ListAdvisoriesQueryParams.safeParse(req.query);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }
  const { page, pageSize, search, category, severity } = parsed.data;
  const filters = [
    eq(advisoriesTable.userId, userId),
    category ? eq(advisoriesTable.category, category) : undefined,
    severity ? eq(advisoriesTable.severity, severity) : undefined,
    search
      ? or(
          ilike(advisoriesTable.cropType, `%${search}%`),
          sql`${advisoriesTable.recommendationPayload}::text ILIKE ${`%${search}%`}`,
        )
      : undefined,
  ].filter(Boolean);
  const where = and(...filters);
  const [rows, totalRows] = await Promise.all([
    db
      .select()
      .from(advisoriesTable)
      .where(where)
      .orderBy(desc(advisoriesTable.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ count: count() }).from(advisoriesTable).where(where),
  ]);

  res.json({
    items: rows.map(toAdvisory),
    page,
    pageSize,
    total: Number(totalRows[0]?.count ?? 0),
  });
});

router.post("/v1/advisories", async (req: AuthedRequest, res) => {
  const userId = requireAuth(req, res);
  if (!userId) return;

  const parsed = GenerateAdvisoryBody.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }
  const input = parsed.data;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: "The advisory engine is not configured yet." });
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are AgriSmart AI, an expert agronomist providing cautious, practical guidance to a farmer.
Prioritize Integrated Pest Management before chemical intervention. Give quantitative field guidance with units.
Return only valid JSON matching this exact shape:
{
  "title": "short report title",
  "summary": "two sentence plain language summary",
  "severity": "low|medium|high|critical",
  "diagnosis": { "possibleIssue": "string", "confidenceScore": 0.0, "keyIdentifiers": ["string"] },
  "actionPlan": [{ "step": 1, "timeframe": "string", "action": "string", "category": "string" }],
  "fertilizerSchedule": { "recommendedFormula": "string", "dosagePerAcre": "string", "applicationMethod": "string" },
  "irrigationAdvice": { "frequency": "string", "waterVolumeM3PerAcre": 0 }
}
Never claim certainty from symptoms alone. Recommend local extension or crop specialist confirmation for high or critical risk.
Field input: ${JSON.stringify(input)}`;
    let output: z.infer<typeof AdvisoryOutputSchema> | undefined;
    let lastError: unknown;
    for (const model of advisoryModels) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            maxOutputTokens: 8192,
          },
        });
        output = parseModelJson(response.text);
        break;
      } catch (error) {
        lastError = error;
        if (isQuotaError(error)) break;
        if (!isUnavailableModelError(error)) throw error;
      }
    }
    if (!output) {
      if (isQuotaError(lastError)) {
        output = createTemporaryFieldPlan(input);
      } else {
        throw lastError ?? new Error("No advisory model was available.");
      }
    }
    const id = randomUUID();
    const [saved] = await db
      .insert(advisoriesTable)
      .values({
        id,
        userId,
        cropType: input.cropType,
        growthStage: input.growthStage,
        category: input.primaryCategory,
        fieldParameters: input,
        severity: output.severity,
        recommendationPayload: output,
      })
      .returning();
    res.status(201).json(toAdvisory(saved));
  } catch (error) {
    req.log?.error({ err: error }, "advisory generation failed");
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("API key") || message.includes("PERMISSION_DENIED")) {
      res.status(503).json({ error: "The advisory engine is not authorized. Check the server Gemini configuration." });
      return;
    }
    if (isQuotaError(error)) {
      res.status(429).json({ error: "The advisory engine has reached its usage limit. Add Gemini billing or use a key with available quota, then try again." });
      return;
    }
    res.status(502).json({ error: "The advisory engine could not read this field note. Please try again." });
  }
});

router.get("/v1/advisories/:id", async (req: AuthedRequest, res) => {
  const userId = requireAuth(req, res);
  if (!userId) return;
  const advisoryId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const [row] = await db
    .select()
    .from(advisoriesTable)
    .where(and(eq(advisoriesTable.id, advisoryId), eq(advisoriesTable.userId, userId)))
    .limit(1);
  if (!row) {
    res.status(404).json({ error: "Advisory not found." });
    return;
  }
  res.json(toAdvisory(row));
});

router.get("/v1/dashboard/summary", async (req: AuthedRequest, res) => {
  const userId = requireAuth(req, res);
  if (!userId) return;
  const rows = await db
    .select()
    .from(advisoriesTable)
    .where(eq(advisoriesTable.userId, userId))
    .orderBy(desc(advisoriesTable.createdAt));
  const advisories = rows.map(toAdvisory);
  const severityBreakdown = ["critical", "high", "medium", "low"].map((severity) => ({
    severity,
    count: advisories.filter((item) => item.severity === severity).length,
  }));
  const crops = new Set(advisories.map((item) => item.cropType.toLowerCase()));
  const confidence =
    advisories.reduce(
      (sum, item) =>
        sum +
        (item.diagnosis as { confidenceScore: number }).confidenceScore,
      0,
    ) /
    Math.max(advisories.length, 1);
  res.json({
    totalAdvisories: advisories.length,
    highPriorityCount: advisories.filter((item) => item.severity === "high" || item.severity === "critical").length,
    activeCrops: crops.size,
    averageConfidence: confidence,
    severityBreakdown,
    recentAdvisories: advisories.slice(0, 5),
  });
});

export default router;