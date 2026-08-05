import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ClerkProvider, SignIn, SignUp, useAuth, useClerk, useUser } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, BarChart3, Check,
  ChevronDown, CircleHelp, Droplets, FileText, Filter, Leaf, LogIn,
  LogOut, Menu, Search, ShieldCheck, Sprout, Tractor, TriangleAlert, UserRound,
  Wheat, X, Zap,
} from 'lucide-react';
import {
  Advisory, AdvisoryInput, AdvisoryInputGrowthStage, AdvisoryInputIrrigationMethod,
  AdvisoryInputPrimaryCategory, AdvisoryInputSoilType,
  getGetAdvisoryQueryKey, getGetDashboardSummaryQueryKey, getListAdvisoriesQueryKey,
  useGenerateAdvisory, useGetAdvisory, useGetDashboardSummary, useHealthCheck,
  useListAdvisories, useSyncProfile,
} from '@workspace/api-client-react';
import { Link, Redirect, Route, Router as WouterRouter, Switch, useLocation, useParams } from 'wouter';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';

const queryClient = new QueryClient();
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const label = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const dateLabel = (value: string) => new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const severityTone = (severity: string) => severity === 'critical' ? 'critical' : severity === 'high' ? 'high' : severity === 'medium' ? 'medium' : 'low';
const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: '#2f6b4f',
    colorForeground: '#203126',
    colorMutedForeground: '#68766e',
    colorBackground: '#fbfaf3',
    colorInput: '#f4f0e5',
    colorInputForeground: '#203126',
    colorNeutral: '#d8d2c2',
    colorDanger: '#b95143',
    fontFamily: 'DM Sans',
    borderRadius: '0.75rem',
  },
  elements: {
    cardBox: 'bg-[#fbfaf3] rounded-2xl w-[440px] max-w-full overflow-hidden',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'text-[#203126]',
    headerSubtitle: 'text-[#68766e]',
    socialButtonsBlockButtonText: 'text-[#203126]',
    formFieldLabel: 'text-[#203126]',
    footerActionLink: 'text-[#2f6b4f]',
    footerActionText: 'text-[#68766e]',
    dividerText: 'text-[#68766e]',
    formButtonPrimary: 'bg-[#2f6b4f] hover:bg-[#24543e]',
    formFieldInput: 'bg-[#f4f0e5] text-[#203126] border-[#d8d2c2]',
    socialButtonsBlockButton: 'border-[#d8d2c2] bg-transparent',
  },
};

function Brand() {
  return <Link href="/" className="brand" data-testid="link-brand"><span className="brand-mark"><Wheat size={20} strokeWidth={2.5} /></span><span>Agri<span>Smart</span></span></Link>;
}

function StatusPill({ severity }: { severity: string }) {
  return <span className={`status-pill ${severityTone(severity)}`} data-testid={`status-severity-${severity}`}><span className="status-dot" />{label(severity)} priority</span>;
}

function userInitials(user: ReturnType<typeof useUser>['user']) {
  if (!user) return 'AG';
  const source = user.fullName || user.primaryEmailAddress?.emailAddress || 'AgriSmart';
  return source
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

function AccountMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useUser();
  const { signOut } = useClerk();
  const [open, setOpen] = useState(false);
  const initials = userInitials(user);
  const displayName = user?.fullName || user?.primaryEmailAddress?.emailAddress || 'Your account';
  const email = user?.primaryEmailAddress?.emailAddress;
  const logout = () => {
    setOpen(false);
    onNavigate?.();
    void signOut({ redirectUrl: basePath || '/' });
  };

  return <div className="account-menu">
    <button
      type="button"
      className="side-profile account-trigger"
      onClick={() => setOpen((current) => !current)}
      aria-expanded={open}
      aria-haspopup="menu"
      data-testid="button-account-menu"
    >
      <div className="avatar">{initials}</div>
      <div className="account-trigger-copy"><strong>{displayName}</strong><small>{email || 'Manage your field desk'}</small></div>
      <ChevronDown size={16} className={open ? 'account-chevron-open' : ''} />
    </button>
    {open && <div className="account-popover" role="menu" data-testid="account-menu">
      <div className="account-popover-heading"><div className="avatar large">{initials}</div><div><strong>{displayName}</strong><small>{email}</small></div></div>
      <div className="account-popover-divider" />
      <Link href="/profile" className="account-menu-item" onClick={() => { setOpen(false); onNavigate?.(); }} role="menuitem" data-testid="link-account-profile"><UserRound size={16} /> My profile</Link>
      <button type="button" className="account-menu-item account-logout" onClick={logout} role="menuitem" data-testid="button-logout"><LogOut size={16} /> Log out</button>
    </div>}
  </div>;
}

function AppShell({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  const { data: health } = useHealthCheck({ query: { queryKey: ['/api/healthz'], staleTime: 60_000 } });
  const nav = [
    { href: '/', title: 'Overview', icon: BarChart3 },
    { href: '/advisory/new', title: 'New advisory', icon: Zap },
    { href: '/history', title: 'Advisory history', icon: FileText },
  ];
  return <div className="app-shell">
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="sidebar-top"><Brand /><button className="icon-button mobile-close" onClick={() => setOpen(false)} aria-label="Close menu" data-testid="button-close-menu"><X size={18} /></button></div>
      <div className="sidebar-intro"><span className="eyebrow">FIELD COMPANION</span><p>Clear answers for the next right move.</p></div>
      <nav className="side-nav">{nav.map(({ href, title, icon: Icon }) => <Link key={href} href={href} onClick={() => setOpen(false)} className={`side-link ${location === href ? 'active' : ''}`} data-testid={`link-nav-${title.toLowerCase().replaceAll(' ', '-')}`}><Icon size={18} /><span>{title}</span>{title === 'New advisory' && <span className="nav-plus">+</span>}</Link>)}</nav>
      <div className="sidebar-grow" />
      <div className="health-card"><div className="health-line"><span className={`pulse ${health?.status === 'ok' ? 'online' : ''}`} /><span>Advisory engine</span></div><strong>{health?.status === 'ok' ? 'Ready for field notes' : 'Checking connection'}</strong><small>Evidence-led guidance, grounded in your inputs.</small></div>
       <AccountMenu onNavigate={() => setOpen(false)} />
    </aside>
    {open && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setOpen(false)} data-testid="button-sidebar-scrim" />}
    <main className="main-shell">
      <header className="topbar"><button className="icon-button menu-toggle" onClick={() => setOpen(true)} aria-label="Open menu" data-testid="button-open-menu"><Menu size={20} /></button><div className="topbar-context"><span className="topbar-kicker">Tuesday, June 18, 2024</span><span className="topbar-location"><span className="location-dot" /> Willamette Valley, OR</span></div><div className="topbar-actions"><button className="icon-button" aria-label="Help" data-testid="button-help"><CircleHelp size={19} /></button><Link href="/advisory/new" className="topbar-cta" data-testid="link-topbar-new"><Zap size={16} /> Ask AgriSmart</Link></div></header>
      <div className="page-wrap">{children}</div>
    </main>
  </div>;
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function LoadingCards() {
  return <div className="loading-grid" data-testid="loading-state">{[1, 2, 3].map((i) => <div className="skeleton-card" key={i}><div className="skeleton-line wide" /><div className="skeleton-line" /><div className="skeleton-line short" /></div>)}</div>;
}

function ErrorState({ onRetry, message = 'We couldn’t reach the advisory engine.' }: { onRetry?: () => void; message?: string }) {
  return <div className="empty-state error-state" data-testid="error-state"><div className="empty-icon"><TriangleAlert size={24} /></div><h3>Something interrupted the field note</h3><p>{message} Check your connection and try again.</p>{onRetry && <button className="button secondary" onClick={onRetry} data-testid="button-retry"><Activity size={16} /> Try again</button>}</div>;
}

function EmptyState({ title = 'Your advisory log is clear', description = 'When a crop question comes up, start here. We’ll keep the answer close.', action = true }: { title?: string; description?: string; action?: boolean }) {
  return <div className="empty-state" data-testid="empty-state"><div className="empty-icon"><Sprout size={24} /></div><h3>{title}</h3><p>{description}</p>{action && <Link href="/advisory/new" className="button primary" data-testid="link-empty-new"><Zap size={16} /> Start an advisory</Link>}</div>;
}

function MetricCard({ label: name, value, detail, accent, icon: Icon }: { label: string; value: string | number; detail: string; accent: string; icon: typeof Activity }) {
  return <div className={`metric-card ${accent}`} data-testid={`metric-${name.toLowerCase().replaceAll(' ', '-')}`}><div className="metric-icon"><Icon size={18} /></div><span className="metric-label">{name}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function Dashboard() {
  const { user } = useUser();
  const { data, isLoading, isError, refetch } = useGetDashboardSummary({ query: { queryKey: getGetDashboardSummaryQueryKey(), staleTime: 30_000 } });
  const summary = data;
  const firstName = user?.firstName || user?.fullName?.split(/\s+/)[0] || 'there';
  return <AppShell><PageHeading eyebrow="FIELD OVERVIEW" title={`Good morning, ${firstName}.`} description="Here’s what your fields are telling you today." action={<Link href="/advisory/new" className="button primary button-large" data-testid="link-dashboard-new"><Zap size={17} /> New advisory</Link>} />
    {isLoading ? <LoadingCards /> : isError ? <ErrorState onRetry={() => refetch()} /> : <div className="dashboard-grid">
      <section className="metrics-row">{[
        ['Advisories saved', summary?.totalAdvisories ?? 0, 'Across your growing season', 'gold', FileText],
        ['High priority', summary?.highPriorityCount ?? 0, 'Worth a look today', 'coral', AlertTriangle],
        ['Active crops', summary?.activeCrops ?? 0, 'Currently in the field', 'blue', Wheat],
        ['Average confidence', `${Math.round((summary?.averageConfidence ?? 0) * 100)}%`, 'Across recent diagnoses', 'sage', ShieldCheck],
      ].map(([name, value, detail, accent, Icon]) => <MetricCard key={name as string} label={name as string} value={value as string | number} detail={detail as string} accent={accent as string} icon={Icon as typeof Activity} />)}</section>
      <div className="dashboard-columns">
        <section className="panel activity-panel"><div className="panel-heading"><div><span className="eyebrow">FIELD SIGNALS</span><h2>Recent advisories</h2></div><Link href="/history" className="text-link" data-testid="link-dashboard-history">View all <ArrowRight size={15} /></Link></div>
          {!summary?.recentAdvisories?.length ? <EmptyState title="No signals yet" description="Your latest crop questions will appear here." /> : <div className="advisory-list">{summary.recentAdvisories.map((item) => <AdvisoryRow key={item.id} advisory={item} />)}</div>}
        </section>
        <section className="panel breakdown-panel"><div className="panel-heading"><div><span className="eyebrow">SEVERITY BREAKDOWN</span><h2>Know what needs attention</h2></div><div className="mini-ring"><span>{summary?.totalAdvisories ?? 0}</span><small>total</small></div></div><SeverityBreakdown items={summary?.severityBreakdown ?? []} /></section>
      </div>
      <section className="field-note"><div className="field-note-mark"><Tractor size={23} /></div><div><span className="eyebrow">A SMALL FIELD NOTE</span><h3>Start with what you can see.</h3><p>Specific observations lead to more useful guidance. Note the leaf position, color, texture, and where the change first appeared.</p></div><Link href="/advisory/new" className="button dark" data-testid="link-field-note-new">Make a note <ArrowRight size={15} /></Link></section>
    </div>}
  </AppShell>;
}

function AdvisoryRow({ advisory }: { advisory: Advisory }) {
  return <Link href={`/advisory/${advisory.id}`} className="advisory-row" data-testid={`link-advisory-${advisory.id}`}><div className={`crop-mark ${severityTone(advisory.severity)}`}><Leaf size={18} /></div><div className="advisory-row-copy"><strong>{advisory.title}</strong><span>{advisory.cropType} · {label(advisory.category)}</span></div><div className="advisory-row-meta"><StatusPill severity={advisory.severity} /><small>{dateLabel(advisory.createdAt)}</small></div><ArrowRight className="row-arrow" size={16} /></Link>;
}

function SeverityBreakdown({ items }: { items: { severity: string; count: number }[] }) {
  const total = Math.max(1, items.reduce((sum, item) => sum + item.count, 0));
  return <div className="severity-breakdown">{['critical', 'high', 'medium', 'low'].map((level) => { const count = items.find((item) => item.severity === level)?.count ?? 0; return <div className="severity-item" key={level}><div className="severity-label"><span className={`severity-swatch ${level}`} />{label(level)}<strong>{count}</strong></div><div className="severity-track"><span className={level} style={{ width: `${Math.max(count ? 8 : 0, count / total * 100)}%` }} /></div></div>; })}</div>;
}

const initialInput: AdvisoryInput = { cropType: '', growthStage: 'vegetative', acreage: 1, soilType: 'silty_loam', soilPh: null, irrigationMethod: 'drip', observedSymptoms: '', primaryCategory: 'general_health' };

function AdvisoryForm() {
  const [, setLocation] = useLocation();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<AdvisoryInput>(initialInput);
  const [error, setError] = useState('');
  const generate = useGenerateAdvisory();
  const setField = <K extends keyof AdvisoryInput>(key: K, value: AdvisoryInput[K]) => setForm((current) => ({ ...current, [key]: value }));
  const next = () => { setError(''); if (step === 1 && (!form.cropType.trim() || !form.acreage)) return setError('Tell us which crop and how much field you’re looking at.'); if (step === 2 && form.observedSymptoms.trim().length < 5) return setError('A few more details will help us read the signal.'); setStep((s) => Math.min(3, s + 1)); };
  const submit = () => { setError(''); generate.mutate({ data: { ...form, acreage: Number(form.acreage), soilPh: form.soilPh === null ? null : Number(form.soilPh) } }, { onSuccess: (advisory) => { queryClient.invalidateQueries({ queryKey: getListAdvisoriesQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }); setLocation(`/advisory/${advisory.id}`); }, onError: (error) => { const apiError = error as { data?: { error?: string }; response?: { data?: { error?: string } } }; const responseError = apiError.data?.error || apiError.response?.data?.error; setError(responseError || 'The field note did not save. Please try again.'); } }); };
  return <AppShell><div className="form-page"><Link href="/" className="back-link" data-testid="link-form-back"><ArrowLeft size={15} /> Back to overview</Link><div className="form-intro"><span className="eyebrow">NEW FIELD NOTE</span><h1>Let’s read the field together.</h1><p>Answer a few practical questions. You’ll get a focused plan, not a wall of agronomy.</p></div><div className="stepper">{['Field basics', 'What you’re seeing', 'Review & ask'].map((name, index) => <div className={`step ${step > index + 1 ? 'done' : ''} ${step === index + 1 ? 'current' : ''}`} key={name}><span>{step > index + 1 ? <Check size={14} /> : index + 1}</span><small>{name}</small></div>)}</div>
    <div className="form-card">{step === 1 && <div className="form-step"><StepTitle number="01" title="Start with the field basics" description="This gives the advice a useful sense of place." /><div className="form-grid"><Field label="What crop are you looking at?" hint="e.g. tomatoes, wheat, apples"><input className="input" value={form.cropType} onChange={(e) => setField('cropType', e.target.value)} placeholder="Name the crop" data-testid="input-crop-type" /></Field><Field label="How much field?" hint="Used for dosage and volume"><div className="input-with-suffix"><input className="input" type="number" min="0.1" step="0.1" value={form.acreage} onChange={(e) => setField('acreage', Number(e.target.value))} data-testid="input-acreage" /><span>acres</span></div></Field></div><Field label="Where is the crop in its cycle?"><div className="choice-grid">{Object.values(AdvisoryInputGrowthStage).map((value) => <Choice key={value} active={form.growthStage === value} onClick={() => setField('growthStage', value)} value={value} testId={`choice-growth-${value}`} />)}</div></Field><Field label="What kind of soil is in this field?"><div className="choice-grid">{Object.values(AdvisoryInputSoilType).map((value) => <Choice key={value} active={form.soilType === value} onClick={() => setField('soilType', value)} value={value} testId={`choice-soil-${value}`} />)}</div></Field><div className="form-grid"><Field label="Soil pH" hint="Optional · 0–14"><input className="input" type="number" min="0" max="14" step="0.1" value={form.soilPh ?? ''} onChange={(e) => setField('soilPh', e.target.value === '' ? null : Number(e.target.value))} placeholder="e.g. 6.5" data-testid="input-soil-ph" /></Field><Field label="How is this field irrigated?"><select className="input select-input" value={form.irrigationMethod} onChange={(e) => setField('irrigationMethod', e.target.value as AdvisoryInputIrrigationMethod)} data-testid="select-irrigation"><option value="drip">Drip irrigation</option><option value="sprinkler">Sprinkler</option><option value="flood">Flood / furrow</option><option value="rainfed">Rainfed</option></select></Field></div></div>}
      {step === 2 && <div className="form-step"><StepTitle number="02" title="What are you noticing?" description="Describe the change in your own words. There’s no wrong way to say it." /><Field label="Primary concern"><div className="category-list">{Object.values(AdvisoryInputPrimaryCategory).map((value) => <button type="button" className={`category-choice ${form.primaryCategory === value ? 'selected' : ''}`} onClick={() => setField('primaryCategory', value)} key={value} data-testid={`button-category-${value}`}><span className="category-icon">{value === 'disease_pest' ? <ShieldCheck size={18} /> : value === 'nutrient_deficiency' ? <Sprout size={18} /> : value === 'irrigation_plan' ? <Droplets size={18} /> : <Activity size={18} />}</span><span><strong>{label(value)}</strong><small>{value === 'disease_pest' ? 'Spots, insects, wilting or spread' : value === 'nutrient_deficiency' ? 'Color change or slow growth' : value === 'irrigation_plan' ? 'Watering rhythm or dry soil' : 'A broad crop health question'}</small></span>{form.primaryCategory === value && <Check size={17} className="category-check" />}</button>)}</div></Field><Field label="Tell us what you can see" hint="Mention where it appears, how long it’s been there, and whether it’s spreading."><textarea className="input textarea" value={form.observedSymptoms} onChange={(e) => setField('observedSymptoms', e.target.value)} placeholder="For example: lower leaves are yellowing from the edges inward, first noticed four days ago after a hot spell..." data-testid="textarea-symptoms" /><small className="char-count">{form.observedSymptoms.length} characters</small></Field><div className="observation-tip"><Leaf size={18} /><span><strong>Good field notes are specific.</strong> “Leaves are curling on the east side of the row” is more useful than “plants look bad.”</span></div></div>}
      {step === 3 && <div className="form-step"><StepTitle number="03" title="Ready to turn this into a plan?" description="Review the field note, then ask AgriSmart for a practical next action." /><div className="review-block"><ReviewItem label="Crop & stage" value={`${form.cropType || 'Unnamed crop'} · ${label(form.growthStage)}`} /><ReviewItem label="Field size & soil" value={`${form.acreage} acres · ${label(form.soilType)}${form.soilPh ? ` · pH ${form.soilPh}` : ''}`} /><ReviewItem label="Focus" value={label(form.primaryCategory)} /><ReviewItem label="What you’re seeing" value={form.observedSymptoms} /></div><div className="review-promise"><ShieldCheck size={20} /><div><strong>Built for a clear next action</strong><p>Your report will include likely identifiers, confidence, timing, irrigation guidance, and a fertilizer schedule where relevant.</p></div></div></div>}
      {error && <div className="form-error" data-testid="form-error"><TriangleAlert size={16} />{error}</div>}<div className="form-actions">{step > 1 && <button className="button secondary" onClick={() => setStep((s) => s - 1)} data-testid="button-form-back"><ArrowLeft size={16} /> Back</button>}<span className="actions-spacer" />{step < 3 ? <button className="button primary" onClick={next} data-testid="button-form-next">Continue <ArrowRight size={16} /></button> : <button className="button primary ask-button" onClick={submit} disabled={generate.isPending} data-testid="button-submit-advisory">{generate.isPending ? 'Reading your field…' : <><Zap size={16} /> Ask AgriSmart</>}</button>}</div></div></div></AppShell>;
}

function StepTitle({ number, title, description }: { number: string; title: string; description: string }) { return <div className="step-title"><span>{number}</span><div><h2>{title}</h2><p>{description}</p></div></div>; }
function Field({ label: name, hint, children }: { label: string; hint?: string; children: React.ReactNode }) { return <label className="field"><span className="field-label">{name}{hint && <small>{hint}</small>}</span>{children}</label>; }
function Choice({ value, active, onClick, testId }: { value: string; active: boolean; onClick: () => void; testId: string }) { return <button type="button" className={`choice ${active ? 'active' : ''}`} onClick={onClick} data-testid={testId}><span>{label(value)}</span>{active && <Check size={14} />}</button>; }
function ReviewItem({ label: name, value }: { label: string; value: string }) { return <div className="review-item"><span>{name}</span><strong>{value}</strong></div>; }

function History() {
  const [search, setSearch] = useState(''); const [severity, setSeverity] = useState(''); const [category, setCategory] = useState('');
  const params = useMemo(() => ({ page: 1, pageSize: 50, ...(search ? { search } : {}), ...(severity ? { severity: severity as 'low' | 'medium' | 'high' | 'critical' } : {}), ...(category ? { category: category as 'disease_pest' | 'nutrient_deficiency' | 'irrigation_plan' | 'general_health' } : {}) }), [search, severity, category]);
  const { data, isLoading, isError, refetch } = useListAdvisories(params, { query: { queryKey: getListAdvisoriesQueryKey(params) } });
  return <AppShell><PageHeading eyebrow="ADVISORY HISTORY" title="Your field notes" description="A living record of what your crops have asked for." action={<Link href="/advisory/new" className="button primary" data-testid="link-history-new"><Zap size={16} /> New advisory</Link>} /><div className="history-tools"><div className="search-wrap"><Search size={17} /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search crops, symptoms, or titles" data-testid="input-history-search" /></div><div className="filter-wrap"><Filter size={16} /><select value={severity} onChange={(e) => setSeverity(e.target.value)} data-testid="select-history-severity"><option value="">All priority</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select><select value={category} onChange={(e) => setCategory(e.target.value)} data-testid="select-history-category"><option value="">All topics</option>{Object.values(AdvisoryInputPrimaryCategory).map((v) => <option value={v} key={v}>{label(v)}</option>)}</select></div></div>{isLoading ? <LoadingCards /> : isError ? <ErrorState onRetry={() => refetch()} /> : !data?.items?.length ? <EmptyState title={search || severity || category ? 'No notes match those filters' : undefined} description={search || severity || category ? 'Try a different search or clear the filters to see more of your field history.' : undefined} action={!search && !severity && !category} /> : <section className="history-list">{data.items.map((item) => <AdvisoryRow key={item.id} advisory={item} />)}</section>}</AppShell>;
}

function AdvisoryDetail() {
  const { id = '' } = useParams<{ id: string }>();
  const { data, isLoading, isError, refetch } = useGetAdvisory(id, { query: { enabled: !!id, queryKey: getGetAdvisoryQueryKey(id), staleTime: 60_000 } });
  if (isLoading) return <AppShell><div className="detail-loading"><div className="skeleton-line short" /><div className="skeleton-line huge" /><div className="skeleton-line wide" /><LoadingCards /></div></AppShell>;
  if (isError || !data) return <AppShell><ErrorState onRetry={() => refetch()} message="This saved advisory may have moved or is temporarily unavailable." /></AppShell>;
  return <AppShell><div className="detail-page"><Link href="/history" className="back-link" data-testid="link-detail-back"><ArrowLeft size={15} /> Back to advisory history</Link><div className="detail-hero"><div><div className="detail-meta"><StatusPill severity={data.severity} /><span>{dateLabel(data.createdAt)}</span><span>{data.cropType} · {label(data.growthStage)}</span></div><h1>{data.title}</h1><p>{data.summary}</p></div><div className="confidence-card"><span>Diagnosis confidence</span><strong>{Math.round(data.diagnosis.confidenceScore * 100)}%</strong><div className="confidence-track"><span style={{ width: `${data.diagnosis.confidenceScore * 100}%` }} /></div></div></div><div className="detail-grid"><div className="detail-main"><section className="report-card"><ReportHeading icon={<ShieldCheck size={18} />} eyebrow="READING THE SIGNAL" title="Likely diagnosis" /><h2 className="diagnosis-title">{data.diagnosis.possibleIssue}</h2><div className="identifier-list">{data.diagnosis.keyIdentifiers.map((x, i) => <div key={i}><Check size={15} />{x}</div>)}</div></section><section className="report-card"><ReportHeading icon={<Zap size={18} />} eyebrow="YOUR ACTION PLAN" title="What to do next" /><div className="action-plan">{data.actionPlan.map((item) => <div className="action-step" key={item.step}><div className="action-number">{String(item.step).padStart(2, '0')}</div><div><span className="action-time">{item.timeframe} · {label(item.category)}</span><p>{item.action}</p></div></div>)}</div></section></div><aside className="detail-aside"><section className="report-card compact"><ReportHeading icon={<Droplets size={18} />} eyebrow="WATERING RHYTHM" title="Irrigation advice" /><div className="advice-stat"><span>Frequency</span><strong>{data.irrigationAdvice.frequency}</strong></div><div className="advice-stat"><span>Water volume</span><strong>{data.irrigationAdvice.waterVolumeM3PerAcre} m³ / acre</strong></div></section><section className="report-card compact"><ReportHeading icon={<Sprout size={18} />} eyebrow="NUTRIENT SUPPORT" title="Fertilizer schedule" /><div className="advice-stat"><span>Formula</span><strong>{data.fertilizerSchedule.recommendedFormula}</strong></div><div className="advice-stat"><span>Dosage</span><strong>{data.fertilizerSchedule.dosagePerAcre}</strong></div><div className="advice-stat"><span>Apply by</span><strong>{data.fertilizerSchedule.applicationMethod}</strong></div></section><section className="report-card compact parameters-card"><ReportHeading icon={<Tractor size={18} />} eyebrow="FIELD PARAMETERS" title="At a glance" />{Object.entries(data.fieldParameters).map(([key, value]) => <div className="parameter" key={key}><span>{label(key)}</span><strong>{String(value)}</strong></div>)}</section></aside></div></div></AppShell>;
}
function ReportHeading({ icon, eyebrow, title }: { icon: React.ReactNode; eyebrow: string; title: string }) { return <div className="report-heading"><span className="report-icon">{icon}</span><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div></div>; }

function ProfilePage() {
  const { user } = useUser();
  const syncProfile = useSyncProfile();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setError('');
    syncProfile.mutate({
      data: {
        fullName: String(values.get('fullName') || ''),
        farmName: String(values.get('farmName') || ''),
        locationRegion: String(values.get('locationRegion') || ''),
        primarySoilType: String(values.get('primarySoilType') || 'silty_loam') as AdvisoryInputSoilType,
        totalAcreage: Number(values.get('totalAcreage') || 0),
      },
    }, {
      onSuccess: () => setSaved(true),
      onError: () => setError('Your field details could not be saved. Please check the form and try again.'),
    });
  };
  return <AppShell><div className="form-page"><Link href="/" className="back-link"><ArrowLeft size={15} /> Back to overview</Link><div className="form-intro"><span className="eyebrow">MY FIELD DESK</span><h1>Keep your field context close.</h1><p>These details help AgriSmart make recommendations more useful to your operation.</p></div><div className="form-card"><form className="form-step" onSubmit={submit}><StepTitle number="01" title="Tell us about your farm" description={user?.primaryEmailAddress?.emailAddress ? `Signed in as ${user.primaryEmailAddress.emailAddress}` : 'Your details stay private to your account.'} /><div className="form-grid"><Field label="Your name"><input className="input" name="fullName" required minLength={2} defaultValue={user?.fullName ?? ''} placeholder="Morgan Stone" /></Field><Field label="Farm name"><input className="input" name="farmName" required minLength={2} placeholder="Meadowstone Farm" /></Field></div><div className="form-grid"><Field label="Region"><input className="input" name="locationRegion" required minLength={2} placeholder="Willamette Valley, OR" /></Field><Field label="Total acreage"><input className="input" name="totalAcreage" type="number" min="0" step="0.1" defaultValue="0" /></Field></div><Field label="Primary soil type"><select className="input select-input" name="primarySoilType" defaultValue="silty_loam">{Object.values(AdvisoryInputSoilType).map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></Field>{error && <div className="form-error"><TriangleAlert size={16} />{error}</div>}{saved && <div className="auth-success compact-success"><div className="success-mark"><Check size={18} /></div><div><strong>Field details saved.</strong><p>Your future advisories can use this context.</p></div></div>}<div className="form-actions"><span className="actions-spacer" /><button className="button primary" type="submit" disabled={syncProfile.isPending}>{syncProfile.isPending ? 'Saving…' : 'Save field details'} <Check size={16} /></button></div></form></div></div></AppShell>;
}

function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const [, setLocation] = useLocation(); const [submitted, setSubmitted] = useState(false); const [authError, setAuthError] = useState('');
  const syncProfile = useSyncProfile();
  const submitAuth = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError('');
    if (mode === 'register') {
      const values = new FormData(event.currentTarget);
      syncProfile.mutate({ data: { fullName: String(values.get('fullName') || ''), farmName: String(values.get('farmName') || ''), locationRegion: String(values.get('locationRegion') || ''), primarySoilType: (String(values.get('primarySoilType') || 'silty_loam') as 'clay' | 'silty_loam' | 'sandy' | 'peat' | 'chalky'), totalAcreage: Number(values.get('totalAcreage') || 0) } }, { onSuccess: () => setSubmitted(true), onError: () => setAuthError('Your profile could not be saved yet. Please check the details and try again.') });
    } else setSubmitted(true);
  };
  return <div className="auth-page"><div className="auth-art"><Brand /><div className="auth-quote"><span className="eyebrow">A CALMER WAY TO FARM</span><h1>Turn the unknown into the next right move.</h1><p>Practical crop guidance for the moment you’re standing in the field.</p><div className="auth-stamp"><Sprout size={20} /><span>Grounded in your observations</span></div></div><div className="auth-art-lines" /></div><div className="auth-form-side"><Link href="/" className="mobile-brand"><Brand /></Link><div className="auth-form"><span className="eyebrow">{mode === 'login' ? 'WELCOME BACK' : 'SET UP YOUR FIELD DESK'}</span><h1>{mode === 'login' ? 'Good to see you again.' : 'Start with a clearer season.'}</h1><p>{mode === 'login' ? 'Your saved field notes are waiting.' : 'Create your account and keep every crop question in one place.'}</p>{submitted ? <div className="auth-success"><div className="success-mark"><Check size={22} /></div><h2>{mode === 'login' ? 'You’re all set.' : 'Your field desk is ready.'}</h2><p>Your profile is ready for the advisory workspace.</p><button className="button primary" onClick={() => setLocation('/')} data-testid="button-auth-continue">Continue to overview <ArrowRight size={16} /></button></div> : <form onSubmit={submitAuth}><Field label="Email address"><input name="email" className="input" type="email" required placeholder="you@farm.com" data-testid="input-auth-email" /></Field>{mode === 'register' && <><Field label="Your name"><input name="fullName" className="input" required placeholder="Morgan Stone" data-testid="input-auth-name" /></Field><Field label="Farm name"><input name="farmName" className="input" required placeholder="Meadowstone Farm" data-testid="input-auth-farm" /></Field><div className="form-grid auth-mini-grid"><Field label="Region"><input name="locationRegion" className="input" required placeholder="Willamette Valley, OR" data-testid="input-auth-region" /></Field><Field label="Acres"><input name="totalAcreage" className="input" type="number" min="0" required placeholder="120" data-testid="input-auth-acres" /></Field></div><Field label="Primary soil"><select name="primarySoilType" className="input select-input" defaultValue="silty_loam" data-testid="select-auth-soil">{Object.values(AdvisoryInputSoilType).map((v) => <option key={v} value={v}>{label(v)}</option>)}</select></Field></>}<Field label="Password"><input name="password" className="input" type="password" required minLength={6} placeholder="At least 6 characters" data-testid="input-auth-password" /></Field>{authError && <div className="form-error" data-testid="auth-error"><TriangleAlert size={15} />{authError}</div>}<button className="button primary auth-submit" type="submit" disabled={syncProfile.isPending} data-testid="button-auth-submit">{mode === 'login' ? <><LogIn size={16} /> Sign in</> : <><Sprout size={16} /> {syncProfile.isPending ? 'Saving your profile…' : 'Create my account'}</>}</button><div className="auth-switch">{mode === 'login' ? <>New to AgriSmart? <Link href="/register" data-testid="link-register">Create an account</Link></> : <>Already have an account? <Link href="/login" data-testid="link-login">Sign in</Link></>}</div></form>}</div><div className="auth-footer"><ShieldCheck size={14} /> Your field notes stay yours.</div></div></div>;
}

function SignInPage() {
  return <div className="clerk-auth-page"><div className="clerk-auth-brand"><Brand /><span className="eyebrow">YOUR FIELD DESK</span></div><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} /></div>;
}

function SignUpPage() {
  return <div className="clerk-auth-page"><div className="clerk-auth-brand"><Brand /><span className="eyebrow">YOUR FIELD DESK</span></div><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} /></div>;
}

function Landing() {
  return <div className="auth-page"><div className="auth-art"><Brand /><div className="auth-quote"><span className="eyebrow">A CALMER WAY TO FARM</span><h1>Turn the unknown into the next right move.</h1><p>Practical crop guidance for the moment you’re standing in the field.</p><div className="auth-stamp"><Sprout size={20} /><span>Grounded in your observations</span></div></div><div className="auth-art-lines" /></div><div className="auth-form-side"><div className="auth-form"><span className="eyebrow">YOUR FIELD DESK</span><h1>Clearer decisions, season after season.</h1><p>Keep every crop question in one place and get a practical plan built from what you can see.</p><div className="landing-actions"><Link href="/sign-up" className="button primary">Create your field desk <ArrowRight size={16} /></Link><Link href="/sign-in" className="button secondary">Sign in to continue <LogIn size={16} /></Link></div><div className="auth-switch"><ShieldCheck size={14} /> Your field notes stay yours.</div></div></div></div>;
}

function Protected({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return <div className="min-h-screen" />;
  if (!isSignedIn) return <Redirect to="/sign-in" />;
  return <>{children}</>;
}

function HomeRoute() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return <div className="min-h-screen" />;
  return isSignedIn ? <Dashboard /> : <Landing />;
}

function Router() { return <Switch><Route path="/" component={HomeRoute} /><Route path="/sign-in/*?" component={SignInPage} /><Route path="/sign-up/*?" component={SignUpPage} /><Route path="/login"><Redirect to="/sign-in" /></Route><Route path="/register"><Redirect to="/sign-up" /></Route><Route path="/profile"><Protected><ProfilePage /></Protected></Route><Route path="/advisory/new"><Protected><AdvisoryForm /></Protected></Route><Route path="/advisory/:id"><Protected><AdvisoryDetail /></Protected></Route><Route path="/history"><Protected><History /></Protected></Route><Route component={NotFound} /></Switch>; }

function ClerkApp() {
  const [, setLocation] = useLocation();
  const stripBase = (path: string) => basePath && path.startsWith(basePath) ? path.slice(basePath.length) || '/' : path;
  return <ClerkProvider publishableKey={clerkPubKey} proxyUrl={clerkProxyUrl} appearance={clerkAppearance} signInUrl={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} localization={{ signIn: { start: { title: 'Welcome back to AgriSmart', subtitle: 'Sign in to access your saved field notes' } }, signUp: { start: { title: 'Create your AgriSmart desk', subtitle: 'Keep every crop question in one place' } } }} routerPush={(to) => setLocation(stripBase(to))} routerReplace={(to) => setLocation(stripBase(to), { replace: true })}><ClerkQueryClientCacheInvalidator /><Router /></ClerkProvider>;
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const previousUserId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (previousUserId.current !== undefined && previousUserId.current !== userId) queryClient.clear();
      previousUserId.current = userId;
    });
    return unsubscribe;
  }, [addListener]);
  return null;
}

function App() { return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={basePath}><ClerkApp /></WouterRouter><Toaster /></TooltipProvider></QueryClientProvider>; }
export default App;