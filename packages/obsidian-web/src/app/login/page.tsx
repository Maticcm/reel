'use client';

import { forwardRef, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { useRefraction, type GlassShape } from '@zakisheriff/liquid-glass';
import {
  ArrowLeft, ArrowRight, Check, Eye, EyeOff, KeyRound, LoaderCircle, Pause, Play, RefreshCw, Server, Trash2, User
} from 'lucide-react';
import { ReelLogo } from '@/components/brand/reel-logo';
import { SpringTabs } from '@/components/obsidian/motion-primitives';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getUserAvatarUrl } from '@/lib/jellyfin/images';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { usePreferencesStore } from '@/store/preferences-store';
import { useUiStore } from '@/store/ui-store';
import { useNavStateStore } from '@/store/nav-state-store';
import { captureLoginArrival, LoginCinema, loginScenes } from './login-cinema';
import styles from './login.module.css';

type AuthMethod = 'password' | 'quick-connect';

const panelSpring = { type: 'spring', stiffness: 440, damping: 39, mass: 0.9 } as const;
const panelFade = { duration: 0.17, ease: [0.2, 0.7, 0.3, 1] } as const;
const glassShape: GlassShape = { kind: 'surface', bezel: 22, thickness: 24, strength: 0.67 };
const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

function subscribeToMotionPreference(update: () => void) {
  const preference = window.matchMedia(reducedMotionQuery);
  preference.addEventListener('change', update);
  return () => preference.removeEventListener('change', update);
}

const LoginPanel = forwardRef<HTMLDivElement, ComponentProps<typeof motion.div>>(
  function LoginPanel(props, ref) {
    const present = useIsPresent();

    return <motion.div {...props} ref={ref} inert={!present} aria-hidden={!present || undefined} />;
  }
);

export default function LoginPage() {
  const router = useRouter();
  const systemReducedMotion = useSyncExternalStore(
    subscribeToMotionPreference, () => window.matchMedia(reducedMotionQuery).matches, () => false
  );
  const reduceMotionOverride = usePreferencesStore((state) => state.reduceMotionOverride);
  const reducedMotion = Boolean(systemReducedMotion || reduceMotionOverride);
  const glassQuality = usePreferencesStore((state) => state.glassQuality);
  const backdropRef = useRef<HTMLDivElement>(null);
  const glassRef = useRef<HTMLDivElement>(null);
  const didNavigate = useRef(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const serverInputRef = useRef<HTMLInputElement>(null);
  const serverButtonRef = useRef<HTMLButtonElement>(null);
  const focusPasswordOnMount = useRef(false);
  const codeRequest = useRef(0);

  const initialized = useAuthStore((state) => state.initialized);
  const connectingServer = useAuthStore((state) => state.connectingServer);
  const authenticating = useAuthStore((state) => state.authenticating);
  const authError = useAuthStore((state) => state.error);
  const allowServerSelection = useAuthStore((state) => state.runtimeConfig.allowServerSelection);
  const servers = useAuthStore((state) => state.servers);
  const activeServer = useAuthStore(selectActiveServer);
  const activeSession = useAuthStore(selectActiveSession);
  const quickConnect = useAuthStore((state) => state.quickConnect);
  const connectServer = useAuthStore((state) => state.connectServer);
  const removeServer = useAuthStore((state) => state.removeServer);
  const loginWithCredentials = useAuthStore((state) => state.loginWithCredentials);
  const startQuickConnect = useAuthStore((state) => state.startQuickConnect);
  const pollQuickConnect = useAuthStore((state) => state.pollQuickConnect);
  const cancelQuickConnect = useAuthStore((state) => state.cancelQuickConnect);
  const clearError = useAuthStore((state) => state.clearError);

  const [serverInput, setServerInput] = useState('');
  const [managingServers, setManagingServers] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authMethod, setAuthMethod] = useState<AuthMethod>('password');
  const [requestingCode, setRequestingCode] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [scene, setScene] = useState({ current: 0, previous: null as number | null });
  const [backdropsPaused, setBackdropsPaused] = useState(false);
  const setLoginArrival = useUiStore((state) => state.setLoginArrival);
  const advanceScene = useCallback((index: number) => {
    setScene((current) => ({ current: index, previous: current.current }));
  }, []);
  const settleScene = useCallback(() => {
    setScene((current) => current.previous === null ? current : { ...current, previous: null });
  }, []);

  const signedIn = Boolean(activeServer && activeSession?.accessToken);
  const canUseQuickConnect = Boolean(activeServer && activeServer.quickConnectEnabled !== false);
  const showServers = initialized && allowServerSelection && (managingServers || !activeServer);
  const showSignIn = initialized && Boolean(activeServer) && !showServers;
  const method = canUseQuickConnect ? authMethod : 'password';
  const stage = showServers ? 'servers' : showSignIn ? method : 'setup';
  const combinedError = formError || authError;
  const backdropAction = backdropsPaused ? 'Play cinematic backdrops' : 'Pause cinematic backdrops';
  const currentScene = loginScenes[scene.current]!;
  const tint = {
    '--login-tint': currentScene.tint,
    '--login-density': `${currentScene.density}%`
  } as CSSProperties;

  useRefraction(glassRef, glassShape, glassQuality === 'high' && !reducedMotion);

  useEffect(() => {
    if (initialized && activeServer && !signedIn) router.prefetch('/');
  }, [initialized, activeServer, signedIn, router]);

  useEffect(() => {
    if (!initialized || !signedIn || didNavigate.current) return;
    didNavigate.current = true;
    setLoginArrival(reducedMotion ? null : captureLoginArrival(backdropRef.current));
    const destination = useNavStateStore.getState().takeSignInReturn();
    router.replace(destination);
  }, [initialized, signedIn, reducedMotion, router, setLoginArrival]);

  useEffect(() => {
    if (stage !== 'quick-connect' || !quickConnect) return;
    let cancelled = false;
    let timer: number;

    const poll = async () => {
      const done = await pollQuickConnect();
      if (cancelled) return;
      if (!done) timer = window.setTimeout(poll, 3000);
    };

    timer = window.setTimeout(poll, 3000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [stage, quickConnect, pollQuickConnect]);

  useEffect(() => {
    if (showServers && managingServers) serverInputRef.current?.focus({ preventScroll: true });
    if (stage === 'password' && focusPasswordOnMount.current) {
      focusPasswordOnMount.current = false;
      passwordInputRef.current?.focus({ preventScroll: true });
    }
  }, [managingServers, showServers, stage]);

  function resetError() {
    setFormError(null);
    clearError();
  }

  async function selectServer(url: string) {
    resetError();
    const entry = await connectServer(url);
    if (!entry) return;

    if (entry.url !== activeServer?.url) {
      setUsername('');
      setPassword('');
      setShowPassword(false);
    }
    setServerInput('');
    setManagingServers(false);
  }

  function handleConnectServer(event: FormEvent) {
    event.preventDefault();
    if (!serverInput.trim()) {
      setFormError('Enter your Jellyfin server address.');
      serverInputRef.current?.focus();
      return;
    }
    void selectServer(serverInput);
  }

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    resetError();
    if (!username.trim()) {
      setFormError('Enter your Jellyfin username to continue.');
      return;
    }
    await loginWithCredentials(username, password);
  }

  async function requestCode() {
    const request = ++codeRequest.current;
    setRequestingCode(true);
    cancelQuickConnect();
    try {
      await startQuickConnect();
    } finally {
      if (request === codeRequest.current) setRequestingCode(false);
    }
  }

  function changeMethod(nextMethod: AuthMethod) {
    setAuthMethod(nextMethod);
    resetError();
    if (nextMethod === 'password') cancelQuickConnect();
    else if (!quickConnect) void requestCode();
  }

  function openServers() {
    resetError();
    cancelQuickConnect();
    setAuthMethod('password');
    setManagingServers(true);
  }

  function closeServers() {
    resetError();
    setManagingServers(false);
    serverButtonRef.current?.focus({ preventScroll: true });
  }

  function selectProfile(name: string) {
    setUsername(name);
    if (method === 'password') {
      resetError();
      passwordInputRef.current?.focus({ preventScroll: true });
    } else {
      focusPasswordOnMount.current = true;
      changeMethod('password');
    }
  }

  const panelMotion = {
    initial: reducedMotion ? false : { opacity: 0, y: 7 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: reducedMotion ? 0 : -5 },
    transition: { ...panelFade, duration: reducedMotion ? 0 : panelFade.duration }
  };

  return (
    <div className={styles.page} data-glass-quality={glassQuality} style={tint}>
      <LoginCinema
        backdropRef={backdropRef}
        current={scene.current}
        previous={scene.previous}
        onAdvance={advanceScene}
        onSettled={settleScene}
        reducedMotion={reducedMotion}
        suspended={backdropsPaused || signedIn || authenticating}
      />
      <div className={styles.brand}><ReelLogo variant="hero" tone="dark" /></div>

      <div className={styles.workspace}>
          <motion.section
            aria-labelledby="login-heading"
            inert={signedIn}
            aria-busy={signedIn || undefined}
            layout={reducedMotion ? false : 'position'}
            animate={signedIn && !reducedMotion ? { opacity: 0, scale: 0.98, y: -7 } : { opacity: 1, scale: 1, y: 0 }}
            transition={{ layout: panelSpring, scale: panelSpring, y: panelSpring, opacity: { duration: 0.23 } }}
            className={styles.content}
          >
            <motion.div
              ref={glassRef}
              aria-hidden="true"
              className={styles.panelSurface}
              layout={!reducedMotion}
              transition={{ layout: panelSpring }}
              style={{ borderRadius: 'var(--login-radius)' }}
            />
            <header className={styles.header}>
              <h1 id="login-heading">{showServers ? 'Connect to Jellyfin' : 'Sign in to Reel'}</h1>
              <p>{showServers ? 'Enter the address you use to open Jellyfin.' : 'Use your Jellyfin account.'}</p>
            </header>

            {activeServer && initialized ? (
              <div className={styles.activeServer}>
                <span className={styles.serverIcon}><Server size={17} aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-semibold" title={activeServer.name}>{activeServer.name}</h2>
                  <p className="truncate text-xs text-text-secondary" title={activeServer.url}>{activeServer.url}</p>
                </div>
                {allowServerSelection ? (
                  <Button
                    ref={serverButtonRef}
                    size="sm"
                    variant="ghost"
                    disabled={authenticating || connectingServer}
                    aria-expanded={showServers}
                    aria-controls="reel-login-panel"
                    onClick={showServers ? closeServers : openServers}
                  >
                    {showServers ? <><ArrowLeft size={14} aria-hidden="true" /> Back</> : 'Servers'}
                  </Button>
                ) : null}
              </div>
            ) : null}

            <motion.div
              id="reel-login-panel"
              className={styles.panel}
              layout={reducedMotion ? false : 'position'}
              transition={{ layout: panelSpring }}
            >
              {combinedError ? (
                <div id="login-error" role="alert" className={styles.error}>
                  {combinedError}
                </div>
              ) : null}

              {showSignIn && canUseQuickConnect ? (
                <SpringTabs
                  layoutId="reel-login-method"
                  label="Sign-in method"
                  activeId={method}
                  onChange={(id) => changeMethod(id as AuthMethod)}
                  disabled={authenticating}
                  className={styles.methods}
                  items={[
                    { id: 'password', label: 'Password' },
                    { id: 'quick-connect', label: 'Quick Connect' }
                  ]}
                />
              ) : null}

              {showSignIn && activeServer && activeServer.publicUsers.length > 0 ? (
                <div className={styles.profiles} aria-label="Profiles" role="group">
                  {activeServer.publicUsers.map((user) => {
                    const avatar = getUserAvatarUrl(activeServer.url, undefined, user);
                    const selected = Boolean(username.trim()) &&
                      username.trim().toLowerCase() === user.Name?.toLowerCase();

                    return (
                      <Button
                        key={user.Id}
                        variant="bare"
                        size="custom"
                        static={Boolean(reducedMotion)}
                        className={styles.profile}
                        aria-pressed={selected}
                        disabled={authenticating}
                        onClick={() => selectProfile(user.Name ?? '')}
                      >
                        {selected ? (
                          <motion.span
                            layoutId={reducedMotion ? undefined : 'reel-login-profile'}
                            transition={panelSpring}
                            className={styles.profileSelection}
                            aria-hidden="true"
                          />
                        ) : null}
                        <span className={styles.avatar}>
                          {avatar ? <img src={avatar} alt="" className="size-full object-cover" /> : <User size={15} aria-hidden="true" />}
                        </span>
                        <span className="relative min-w-0 truncate">{user.Name}</span>
                      </Button>
                    );
                  })}
                </div>
              ) : null}

              <div className={styles.panelStack}>
                <AnimatePresence mode="popLayout" initial={false}>
                  <LoginPanel key={stage} {...panelMotion} className={styles.panelBody}>
                    {stage === 'servers' ? (
                      <form onSubmit={handleConnectServer} className={styles.form}>
                        <div>
                          <label htmlFor="obsidian-server-url">Jellyfin server URL</label>
                          <Input
                            ref={serverInputRef}
                            id="obsidian-server-url"
                            name="serverUrl"
                            type="url"
                            inputMode="url"
                            autoComplete="url"
                            placeholder="https://media.example.com"
                            value={serverInput}
                            aria-invalid={Boolean(combinedError)}
                            aria-describedby={combinedError ? 'login-error' : undefined}
                            onChange={(event) => setServerInput(event.target.value)}
                          />
                        </div>
                        <Button type="submit" className={styles.primary} loading={connectingServer} static={Boolean(reducedMotion)}>
                          {connectingServer ? 'Connecting…' : 'Connect'}
                          <ArrowRight size={17} aria-hidden="true" />
                        </Button>

                        {servers.length > 0 ? (
                          <div className={styles.savedServers}>
                            <h2>Saved servers</h2>
                            <ul>
                              {servers.map((server) => (
                                <li key={server.url} className={styles.savedServer}>
                                  <Button
                                    variant="bare"
                                    size="custom"
                                    className={styles.savedServerButton}
                                    disabled={connectingServer}
                                    aria-current={server.url === activeServer?.url || undefined}
                                    onClick={() => void selectServer(server.url)}
                                  >
                                    {server.url === activeServer?.url ? <Check size={16} aria-hidden="true" /> : <Server size={16} aria-hidden="true" />}
                                    <span className="min-w-0">
                                      <span className="block truncate text-sm font-medium">{server.name}</span>
                                      <span className="block truncate text-xs text-text-secondary">{server.url}</span>
                                    </span>
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Remove server ${server.name}`}
                                    disabled={connectingServer}
                                    onClick={() => removeServer(server.url)}
                                  >
                                    <Trash2 size={15} aria-hidden="true" />
                                  </Button>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </form>
                    ) : stage === 'password' ? (
                      <form onSubmit={handleLogin} className={styles.form}>
                        <div>
                          <label htmlFor="obsidian-username">Username</label>
                          <Input
                            id="obsidian-username"
                            name="username"
                            autoComplete="username"
                            autoCapitalize="none"
                            spellCheck={false}
                            value={username}
                            aria-invalid={Boolean(combinedError)}
                            aria-describedby={combinedError ? 'login-error' : undefined}
                            onChange={(event) => setUsername(event.target.value)}
                          />
                        </div>
                        <div>
                          <label htmlFor="obsidian-password">Password</label>
                          <div className="relative">
                            <Input
                              ref={passwordInputRef}
                              id="obsidian-password"
                              name="password"
                              type={showPassword ? 'text' : 'password'}
                              autoComplete="current-password"
                              value={password}
                              aria-invalid={Boolean(combinedError)}
                              aria-describedby={combinedError ? 'login-error' : undefined}
                              onChange={(event) => setPassword(event.target.value)}
                              className="pr-12"
                            />
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute right-1 top-1/2 -translate-y-1/2"
                            >
                              {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                            </Button>
                          </div>
                        </div>
                        <Button type="submit" className={styles.primary} loading={authenticating} static={Boolean(reducedMotion)}>
                          {authenticating ? 'Signing in…' : 'Sign in'}
                          <ArrowRight size={17} aria-hidden="true" />
                        </Button>
                      </form>
                    ) : stage === 'quick-connect' ? (
                      <div className={styles.quickConnect}>
                        <KeyRound size={23} aria-hidden="true" />
                        <h2>Approve with Quick Connect</h2>
                        <p>Open Quick Connect on a signed-in Jellyfin device and enter this code.</p>
                        <div className={styles.code} role="status" aria-busy={requestingCode}>
                          {quickConnect ? (
                            <span aria-label={`Quick Connect code ${quickConnect.code.split('').join(' ')}`}>{quickConnect.code}</span>
                          ) : requestingCode ? (
                            <>
                              <LoaderCircle size={25} aria-hidden="true" className="motion-safe:animate-spin" />
                              <span className="sr-only">Getting a code…</span>
                            </>
                          ) : (
                            <span className="text-sm tracking-normal text-text-secondary">No code available</span>
                          )}
                        </div>
                        <Button variant="ghost" loading={requestingCode} onClick={() => void requestCode()}>
                          <RefreshCw size={15} aria-hidden="true" /> Refresh code
                        </Button>
                      </div>
                    ) : (
                      <p className="text-sm text-text-secondary" role="status">
                        {initialized ? 'No Jellyfin server is configured. Contact your Reel administrator.' : 'Looking for your Jellyfin server…'}
                      </p>
                    )}
                  </LoginPanel>
                </AnimatePresence>
              </div>
            </motion.div>

            {activeServer?.branding?.LoginDisclaimer && showSignIn ? (
              <p className={styles.disclaimer}>{activeServer.branding.LoginDisclaimer}</p>
            ) : null}
          </motion.section>
      </div>
      {!reducedMotion && (
        <button
          type="button"
          className={styles.cinemaControl}
          aria-label={backdropAction}
          title={backdropAction}
          onClick={() => setBackdropsPaused(!backdropsPaused)}
        >
          {backdropsPaused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}
