'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  User as UserIcon
} from 'lucide-react';
import { getUserAvatarUrl } from '@/lib/jellyfin/images';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { usePreferencesStore } from '@/store/preferences-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { ReelLogo } from '@/components/brand/reel-logo';
import { DynamicStatusPill, SpringTabs } from '@/components/obsidian/motion-primitives';
import { cn } from '@/lib/utils';

const MotionButton = motion.create(Button);

export default function LoginPage() {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const initialized = useAuthStore((s) => s.initialized);
  const connectingServer = useAuthStore((s) => s.connectingServer);
  const authenticating = useAuthStore((s) => s.authenticating);
  const authError = useAuthStore((s) => s.error);
  const runtimeConfig = useAuthStore((s) => s.runtimeConfig);
  const servers = useAuthStore((s) => s.servers);
  const activeServer = useAuthStore(selectActiveServer);
  const activeSession = useAuthStore(selectActiveSession);
  const quickConnect = useAuthStore((s) => s.quickConnect);
  const connectServer = useAuthStore((s) => s.connectServer);
  const removeServer = useAuthStore((s) => s.removeServer);
  const loginWithCredentials = useAuthStore((s) => s.loginWithCredentials);
  const startQuickConnect = useAuthStore((s) => s.startQuickConnect);
  const pollQuickConnect = useAuthStore((s) => s.pollQuickConnect);
  const cancelQuickConnect = useAuthStore((s) => s.cancelQuickConnect);
  const clearError = useAuthStore((s) => s.clearError);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);

  const isAlreadySignedIn = Boolean(activeServer && activeSession?.accessToken);

  const [serverInput, setServerInput] = useState('');
  const [showAddServer, setShowAddServer] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authTab, setAuthTab] = useState<'password' | 'quick-connect'>('password');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (initialized && isAlreadySignedIn) {
      router.replace('/');
    }
  }, [initialized, isAlreadySignedIn, router]);

  useEffect(() => {
    if (authTab !== 'quick-connect' || !quickConnect) {
      return;
    }

    const timer = window.setInterval(async () => {
      const done = await pollQuickConnect();
      if (done) {
        router.replace('/');
      }
    }, 3000);

    return () => window.clearInterval(timer);
  }, [authTab, quickConnect, pollQuickConnect, router]);

  const handleConnectServer = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    clearError();

    if (!serverInput.trim()) {
      setFormError('Enter your Jellyfin server address.');
      return;
    }

    const entry = await connectServer(serverInput);
    if (entry) {
      setServerInput('');
      setShowAddServer(false);
    }
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    clearError();

    if (!username.trim()) {
      setFormError('Enter your Jellyfin username to continue.');
      return;
    }

    const ok = await loginWithCredentials(username, password);
    if (ok) {
      router.replace('/');
    }
  };

  const combinedError = formError || authError;

  return (
    <div
      className="relative flex min-h-dvh w-full flex-col justify-between overflow-hidden px-4 py-6 sm:px-8 sm:py-8"
    >
      {/* Full-viewport chill animated ambient blooms */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="reel-bloom-1 absolute -top-40 left-1/2 h-[560px] w-[820px] -translate-x-1/2 rounded-full opacity-90"
          style={{
            background:
              'radial-gradient(circle, rgba(0,168,225,0.16) 0%, rgba(12,74,110,0.06) 46%, transparent 72%)'
          }}
        />
        <div
          className="reel-bloom-2 absolute -bottom-48 -right-[10%] h-[540px] w-[720px] rounded-full opacity-85"
          style={{
            background:
              'radial-gradient(circle, rgba(56,97,232,0.14) 0%, rgba(30,58,138,0.06) 46%, transparent 74%)'
          }}
        />
        <div
          className="reel-bloom-4 absolute -bottom-44 -left-[12%] h-[480px] w-[640px] rounded-full opacity-80"
          style={{
            background:
              'radial-gradient(circle, rgba(0,168,225,0.11) 0%, rgba(15,23,42,0.05) 48%, transparent 74%)'
          }}
        />
      </div>

      {/* Top Brand & Server Status Bar */}
      <header className="relative z-10 mx-auto flex min-h-[5.25rem] w-full max-w-5xl flex-wrap items-start justify-between gap-3 sm:min-h-14 sm:items-center">
        <ReelLogo variant="hero" showTagline />

        {activeServer ? (
          runtimeConfig.allowServerSelection ? (
            <Button
              variant="bare"
              size="custom"
              type="button"
              onClick={() => setShowAddServer((v) => !v)}
              aria-expanded={showAddServer}
              className="rounded-full transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
            >
              <DynamicStatusPill
                tone="success"
                label={activeServer.name}
                detail={`Jellyfin ${activeServer.version}`}
              />
            </Button>
          ) : (
            <DynamicStatusPill
              tone="success"
              label={activeServer.name}
              detail={`Jellyfin ${activeServer.version}`}
            />
          )
        ) : runtimeConfig.defaultServerUrls[0] || !initialized ? (
          <DynamicStatusPill
            tone="warning"
            label={connectingServer || !initialized ? 'Connecting server…' : 'Server configured'}
            detail={runtimeConfig.defaultServerUrls[0]}
          />
        ) : (
          <DynamicStatusPill tone="neutral" label="Connect a Jellyfin server" />
        )}
      </header>

      {/* Main Apple TV Liquid Glass Cinema Container */}
      <div className="relative z-10 mx-auto my-6 w-full max-w-[960px]">
        <div className="min-h-[420px] sm:min-h-[440px]">
          <LiquidGlassSurface
            tier="prominent"
            interactiveSheen
            glassQuality={glassQuality}
            className="rounded-[1.625rem] sm:rounded-[1.875rem] p-4 sm:p-8 lg:p-10 ring-1 ring-white/12"
          >
            <div className="grid gap-5 sm:gap-7 lg:grid-cols-[1.08fr_0.92fr] lg:gap-10">
              {/* Left column: Server header, expandable Server Manager, Apple TV Circular Profiles */}
              <div className="flex flex-col justify-between gap-6">
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
                        <ShieldCheck className="size-3.5" aria-hidden="true" />
                        <span>Self-Hosted Cinema &amp; Music</span>
                      </p>
                      <h1 className="mt-2 obsidian-type-page text-text-primary text-balance">
                        {activeServer
                          ? `Sign in to ${activeServer.name}`
                          : 'Connect your media server'}
                      </h1>
                      <p className="mt-2 text-sm leading-relaxed text-text-secondary text-pretty">
                        {activeServer
                          ? 'Choose your profile or authenticate below to enter Reel.'
                          : 'Enter the address of your self-hosted Jellyfin server.'}
                      </p>
                    </div>

                    {activeServer && runtimeConfig.allowServerSelection ? (
                      <Button
                        size="sm"
                        variant={showAddServer ? 'glass' : 'secondary'}
                        onClick={() => setShowAddServer((v) => !v)}
                        className="shrink-0"
                      >
                        <Server className="size-3.5" aria-hidden="true" />
                        <span>{showAddServer ? 'Done' : 'Servers'}</span>
                      </Button>
                    ) : null}
                  </div>

                  {/* Smooth Expandable Server Drawer */}
                  <AnimatePresence initial={false}>
                    {((initialized && !activeServer) || showAddServer) && runtimeConfig.allowServerSelection ? (
                      <motion.form
                        key="server-drawer"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        onSubmit={handleConnectServer}
                        className="mt-5 overflow-hidden"
                      >
                        <div className="space-y-3 rounded-[var(--radius-panel)] border border-white/12 bg-black/25 p-4">
                          <label
                            htmlFor="obsidian-server-url"
                            className="block text-xs font-medium text-text-secondary"
                          >
                            Jellyfin server URL
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2.5">
                            <Input
                              id="obsidian-server-url"
                              name="serverUrl"
                              type="url"
                              inputMode="url"
                              placeholder="https://media.example.com"
                              value={serverInput}
                              onChange={(e) => setServerInput(e.target.value)}
                              className="bg-surface/80"
                            />
                            <Button type="submit" loading={connectingServer} className="shrink-0">
                              <Plus className="size-4" aria-hidden="true" />
                              <span>{connectingServer ? 'Connecting…' : 'Connect'}</span>
                            </Button>
                          </div>

                          {servers.length > 0 ? (
                            <div className="pt-2 space-y-1.5">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                                Saved servers
                              </p>
                              {servers.map((srv) => {
                                const isCurrent = srv.url === activeServer?.url;
                                return (
                                  <div
                                    key={srv.url}
                                    className={cn(
                                      'flex items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-xs transition-colors',
                                      isCurrent
                                        ? 'border-accent/45 bg-accent/10'
                                        : 'border-white/10 bg-surface/65 hover:border-white/20'
                                    )}
                                  >
                                    <Button
                                      variant="bare"
                                      size="custom"
                                      type="button"
                                      onClick={() => void connectServer(srv.url)}
                                      className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                                    >
                                      <CheckCircle2
                                        className={cn(
                                          'size-4 shrink-0',
                                          isCurrent ? 'text-accent' : 'text-text-muted'
                                        )}
                                        aria-hidden="true"
                                      />
                                      <span className="truncate font-medium text-text-primary">
                                        {srv.name}
                                      </span>
                                      <span className="truncate text-text-muted">{srv.url}</span>
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      type="button"
                                      aria-label={`Remove server ${srv.name}`}
                                      onClick={() => removeServer(srv.url)}
                                      className="text-text-muted hover:bg-white/10 hover:text-error"
                                    >
                                      <Trash2 className="size-3.5" aria-hidden="true" />
                                    </Button>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      </motion.form>
                    ) : null}
                  </AnimatePresence>

                  {/* Apple TV Circular Public User Profiles */}
                  {activeServer && activeServer.publicUsers.length > 0 ? (
                    <div className="mt-5 sm:mt-7">
                      <div className="flex items-center justify-between">
                        <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">
                          Profiles
                        </h2>
                        <span className="obsidian-type-meta text-text-muted">
                          {activeServer.publicUsers.length}{' '}
                          {activeServer.publicUsers.length === 1 ? 'profile' : 'profiles'}
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                        {activeServer.publicUsers.map((user) => {
                          const avatar = getUserAvatarUrl(activeServer.url, undefined, user);
                          const selected =
                            username.trim().toLowerCase() === (user.Name ?? '').toLowerCase() &&
                            username.trim().length > 0;

                          return (
                            <MotionButton variant="bare" size="custom" static
                              key={user.Id}
                              type="button"
                              aria-pressed={selected}
                              whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                              whileHover={reducedMotion ? undefined : { y: -2 }}
                              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                              onClick={() => {
                                setUsername(user.Name ?? '');
                                setFormError(null);
                                clearError();
                                if (authTab !== 'password') {
                                  cancelQuickConnect();
                                  setAuthTab('password');
                                }
                                window.requestAnimationFrame(() => {
                                  passwordInputRef.current?.focus();
                                });
                              }}
                              className={cn(
                                'group flex flex-col items-center gap-2 rounded-[var(--radius-panel)] border p-3 sm:p-3.5 text-center transition-colors duration-150 cursor-pointer',
                                selected
                                  ? 'border-accent/65 bg-accent/14 text-text-primary shadow-[0_12px_28px_-14px_rgba(0,168,225,0.65)]'
                                  : 'border-white/10 bg-white/[0.035] text-text-secondary hover:border-white/25 hover:bg-white/[0.07] hover:text-text-primary'
                              )}
                            >
                              <div
                                className={cn(
                                  'flex size-12 sm:size-16 items-center justify-center overflow-hidden rounded-full bg-elevated transition-shadow duration-150',
                                  selected
                                    ? 'ring-2 ring-accent ring-offset-2 ring-offset-[#101216]'
                                    : 'ring-1 ring-white/15 group-hover:ring-white/30'
                                )}
                              >
                                {avatar ? (
                                  <img src={avatar} alt="" className="size-full object-cover" />
                                ) : (
                                  <UserIcon className="size-6 text-text-muted" aria-hidden="true" />
                                )}
                              </div>
                              <span className="w-full truncate text-xs font-semibold">
                                {user.Name}
                              </span>
                            </MotionButton>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>

                {activeServer?.branding?.LoginDisclaimer ? (
                  <p className="rounded-[var(--radius-control)] border border-white/8 bg-white/[0.025] px-3.5 py-2.5 text-xs leading-relaxed text-text-muted">
                    {activeServer.branding.LoginDisclaimer}
                  </p>
                ) : null}
              </div>

              {/* Right column: Elevated Credentials & Quick Connect Surface */}
              <div className="flex flex-col justify-center rounded-[var(--radius-panel)] border border-white/12 bg-black/28 p-5 sm:p-7 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
                <div className="flex items-center justify-between gap-3">
                  <SpringTabs
                    layoutId="obsidian-login-tabs"
                    activeId={authTab}
                    onChange={(id) => {
                      const nextTab = id as 'password' | 'quick-connect';
                      setAuthTab(nextTab);
                      setFormError(null);
                      clearError();
                      if (nextTab === 'password') {
                        cancelQuickConnect();
                      } else if (!quickConnect) {
                        void startQuickConnect();
                      }
                    }}
                    items={[
                      { id: 'password', label: 'Password' },
                      ...(activeServer?.quickConnectEnabled !== false
                        ? [{ id: 'quick-connect', label: 'Quick Connect' }]
                        : [])
                    ]}
                  />
                </div>

                <AnimatePresence initial={false}>
                  {combinedError ? (
                    <motion.div
                      key="login-error"
                      id="login-error"
                      role="alert"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16 }}
                      className="mt-5 rounded-[var(--radius-control)] border border-error/45 bg-error/14 px-3.5 py-2.5 text-sm text-error"
                    >
                      {combinedError}
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <AnimatePresence mode="wait" initial={false}>
                  {authTab === 'password' ? (
                    <motion.form
                      key="password-form"
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 6 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      onSubmit={handleLogin}
                      className="mt-6 space-y-4"
                    >
                      <div>
                        <label
                          htmlFor="obsidian-username"
                          className="mb-1.5 block text-xs font-medium text-text-secondary"
                        >
                          Username
                        </label>
                        <Input
                          id="obsidian-username"
                          name="username"
                          autoComplete="username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="Enter username"
                          aria-invalid={Boolean(combinedError)}
                          aria-describedby={combinedError ? 'login-error' : undefined}
                          className="bg-surface/80"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="obsidian-password"
                          className="mb-1.5 block text-xs font-medium text-text-secondary"
                        >
                          Password
                        </label>
                        <div className="relative">
                          <Input
                            ref={passwordInputRef}
                            id="obsidian-password"
                            name="password"
                            aria-invalid={Boolean(combinedError)}
                            aria-describedby={combinedError ? 'login-error' : undefined}
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter password"
                            className="bg-surface/80 pr-11"
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            type="button"
                            aria-pressed={showPassword}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 text-text-secondary hover:bg-white/10 hover:text-text-primary"
                          >
                            {showPassword ? (
                              <EyeOff className="size-4" aria-hidden="true" />
                            ) : (
                              <Eye className="size-4" aria-hidden="true" />
                            )}
                          </Button>
                        </div>
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        className="mt-2 w-full"
                        disabled={!activeServer}
                        loading={authenticating}
                      >
                        {authenticating ? 'Signing in…' : 'Sign in'}
                      </Button>
                    </motion.form>
                  ) : (
                    <motion.div
                      key="quick-connect-panel"
                      initial={{ opacity: 0, x: 6 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -6 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="mt-6 space-y-4 text-center"
                    >
                      <div className="mx-auto inline-flex size-12 items-center justify-center rounded-full border border-accent/35 bg-accent/15 text-accent">
                        <KeyRound className="size-6" aria-hidden="true" />
                      </div>
                      <h2 className="text-lg font-semibold text-text-primary">
                        Approve with Quick Connect
                      </h2>
                      <p className="text-sm text-text-secondary text-pretty">
                        Open a signed-in Jellyfin device, choose Quick Connect, and enter this code.
                      </p>

                      <div className="rounded-[var(--radius-panel)] border border-white/15 bg-canvas/75 py-5">
                        <p className="font-mono text-3xl font-bold tracking-[0.24em] text-text-primary tabular-nums">
                          {quickConnect?.code ?? '------'}
                        </p>
                      </div>

                      <div className="flex justify-center gap-3 pt-1">
                        <Button variant="secondary" onClick={() => void startQuickConnect()}>
                          <RefreshCw className="size-3.5" aria-hidden="true" />
                          <span>Refresh code</span>
                        </Button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </LiquidGlassSurface>
        </div>
      </div>

      <footer className="relative z-10 mx-auto w-full max-w-5xl text-center text-xs text-text-muted">
        Reel connects directly to your self-hosted Jellyfin server. No credentials are stored by
        Reel servers.
      </footer>
    </div>
  );
}
