'use client';

import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { LogOut, Server, Shield, Trash2, UserCheck, Users } from 'lucide-react';
import { getObsidianDeviceId } from '@/lib/jellyfin/client';
import { notify } from '@/components/obsidian/toast-provider';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  DialogHeader
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { revealFocusedSettingAction, SettingsRow, SettingsSection, SettingsStatusBanner } from './settings-primitives';

const accountActionClass = 'max-w-full whitespace-normal px-[min(0.875rem,4vw)] text-left';

function revealFocusedAccountAction(event: FocusEvent<HTMLButtonElement>) {
  revealFocusedSettingAction(event, 'center');
}

export function AccountSection() {
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const servers = useAuthStore((s) => s.servers);
  const allowServerSelection = useAuthStore((s) => s.runtimeConfig.allowServerSelection);
  const removeServer = useAuthStore((s) => s.removeServer);
  const switchUser = useAuthStore((s) => s.switchUser);
  const logout = useAuthStore((s) => s.logout);

  const scopeKey = `${server?.url ?? ''}::${session?.user.Id ?? ''}`;

  const [signOutState, setSignOutState] = useState<{
    scope: string;
    open: boolean;
    signingOut: boolean;
    error: string | null;
  }>({ scope: scopeKey, open: false, signingOut: false, error: null });
  const confirmSignOutOpen = signOutState.scope === scopeKey && signOutState.open;
  const signingOut = signOutState.scope === scopeKey && signOutState.signingOut;
  const signOutError = signOutState.scope === scopeKey ? signOutState.error : null;

  const [removeServerState, setRemoveServerState] = useState<{
    scope: string;
    target: { url: string; name: string } | null;
  }>({ scope: scopeKey, target: null });
  const serverToRemove =
    removeServerState.scope === scopeKey && allowServerSelection !== false
      ? removeServerState.target
      : null;

  const mountedRef = useRef(true);
  const scopeRef = useRef(scopeKey);
  const signOutSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    scopeRef.current = scopeKey;
  }, [scopeKey]);

  const username = session?.user.Name ?? 'Reel Profile';
  const initials = username.slice(0, 2).toUpperCase();
  const isAdmin = Boolean(session?.user.Policy?.IsAdministrator);
  const deviceId = typeof window !== 'undefined' ? getObsidianDeviceId() : 'obsidian-ssr-device';

  const handleConfirmSignOut = async () => {
    const capturedScope = scopeKey;
    const seq = ++signOutSeqRef.current;
    setSignOutState({ scope: capturedScope, open: true, signingOut: true, error: null });
    try {
      await logout();
      if (!mountedRef.current || scopeRef.current !== capturedScope || signOutSeqRef.current !== seq) {
        return;
      }
      setSignOutState({ scope: capturedScope, open: false, signingOut: false, error: null });
    } catch {
      if (!mountedRef.current || scopeRef.current !== capturedScope || signOutSeqRef.current !== seq) {
        return;
      }
      setSignOutState({
        scope: capturedScope,
        open: true,
        signingOut: false,
        error: 'Unable to sign out cleanly. Try again.'
      });
    } finally {
      if (mountedRef.current) {
        if (scopeRef.current !== capturedScope) {
          setSignOutState((prev) =>
            prev.scope === capturedScope
              ? { scope: capturedScope, open: false, signingOut: false, error: null }
              : prev
          );
        } else if (signOutSeqRef.current === seq) {
          setSignOutState((prev) =>
            prev.scope === capturedScope ? { ...prev, signingOut: false } : prev
          );
        }
      }
    }
  };

  return (
    <div className="@container space-y-6 wrap-anywhere">
      {/* Identity Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-panel)] border border-white/[0.08] bg-surface/90 p-[min(1.25rem,5vw)] shadow-[0_10px_30px_-18px_rgba(0,0,0,0.65)]">
        <div className="flex min-w-0 items-center gap-[min(1rem,4vw)]">
          <div
            aria-hidden="true"
            className="flex size-[min(3.5rem,56px)] shrink-0 items-center justify-center rounded-full border border-accent/35 bg-accent/18 text-[min(1.125rem,18px)] font-semibold text-accent @max-[10.5rem]:hidden"
          >
            {initials}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-text-primary">{username}</h2>
              <Badge className="max-w-full whitespace-normal" variant={isAdmin ? 'glass' : 'neutral'}>
                {isAdmin ? (
                  <>
                    <Shield className="size-3 text-accent" aria-hidden="true" />
                    <span>Administrator</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="size-3 text-accent" aria-hidden="true" />
                    <span>Standard User</span>
                  </>
                )}
              </Badge>
            </div>
            <p className="text-xs text-text-secondary">
              Connected to <span className="font-medium text-text-primary">{server?.name ?? 'Jellyfin'}</span>
              {server?.version ? ` · Jellyfin v${server.version}` : ''}
            </p>
          </div>
        </div>
      </div>

      <SettingsSection
        title="Active Jellyfin Session"
        description="Authenticated via official Jellyfin credentials. Session tokens remain hidden and never appear in the interface."
      >
        <SettingsRow
          label="Connected server"
          description={server?.url ?? 'Unknown endpoint'}
          control={
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success">
              <Server className="size-3.5" aria-hidden="true" />
              <span>Active</span>
            </span>
          }
        />

        <SettingsRow
          label="Quick Connect support"
          description="Indicates whether passwordless code approval is enabled on this Jellyfin server."
          control={
            <Badge variant={server?.quickConnectEnabled ? 'success' : 'neutral'}>
              {server?.quickConnectEnabled ? 'Available' : 'Disabled on server'}
            </Badge>
          }
        />

        <SettingsRow
          label="Client device ID"
          description="Persistent Reel device identifier sent to Jellyfin for transcoding and session tracking."
          control={
            <code className="block max-w-[min(100%,14rem)] truncate rounded-md border border-white/10 bg-elevated/60 px-2.5 py-1 font-mono text-[11px] text-text-secondary">
              {deviceId}
            </code>
          }
        />
      </SettingsSection>

      {servers.length > 0 ? (
        <SettingsSection
          title="Saved Jellyfin Servers"
          description="Manage servers remembered by this browser profile."
        >
          {servers.map((entry) => {
            const isActive = entry.url === server?.url;
            return (
              <SettingsRow
                key={entry.url}
                label={entry.name}
                description={`${entry.url} · v${entry.version}`}
                control={
                  isActive ? (
                    <Badge variant="success">Active</Badge>
                  ) : allowServerSelection === false ? (
                    <Badge variant="neutral">Configured</Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className={accountActionClass}
                      onFocus={revealFocusedAccountAction}
                      onClick={() =>
                        setRemoveServerState({
                          scope: scopeKey,
                          target: { url: entry.url, name: entry.name }
                        })
                      }
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </Button>
                  )
                }
              />
            );
          })}
        </SettingsSection>
      ) : null}

      <SettingsSection
        title="Session Management"
        description="Switch to a different Jellyfin account or end this browser session."
      >
        <SettingsRow
          label="Switch profile or server"
          description="Returns to the login screen so you can sign in with another Jellyfin account or server."
          control={
            <Button
              variant="secondary"
              size="sm"
              className={accountActionClass}
              onFocus={revealFocusedAccountAction}
              onClick={switchUser}
            >
              <Users className="size-[min(0.875rem,14px)]" aria-hidden="true" />
              <span>Switch profile or server</span>
            </Button>
          }
        />

        <SettingsRow
          label="Sign out"
          description="Revokes your local session token on this device. Your library and synced My List remain untouched."
          control={
            <Button
              variant="destructive"
              size="sm"
              className={accountActionClass}
              onFocus={revealFocusedAccountAction}
              onClick={() => {
                setSignOutState({ scope: scopeKey, open: true, signingOut: false, error: null });
              }}
            >
              <LogOut className="size-[min(0.875rem,14px)]" aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          }
        />
      </SettingsSection>

      <AlertDialog
        open={confirmSignOutOpen}
        onOpenChange={(open) => {
          if (!signingOut) {
            setSignOutState({
              scope: scopeKey,
              open,
              signingOut: false,
              error: open ? signOutError : null
            });
          }
        }}
      >
        <AlertDialogContent
          footer={
            <AlertDialogFooter>
              <AlertDialogCancel asChild>
                <Button variant="secondary" disabled={signingOut}>
                  Cancel
                </Button>
              </AlertDialogCancel>
              <Button
                variant="destructive"
                loading={signingOut}
                onClick={() => void handleConfirmSignOut()}
              >
                Sign out
              </Button>
            </AlertDialogFooter>
          }
        >
          <DialogHeader className="pr-0">
            <AlertDialogTitle className="leading-tight [@media(max-height:360px)]:text-lg [@media(max-height:360px)]:leading-tight">Sign out of {server?.name ?? 'Jellyfin'}?</AlertDialogTitle>
            <AlertDialogDescription>
              This ends your current session for {username} on this browser. Your synced My List and server media remain intact.
            </AlertDialogDescription>
          </DialogHeader>

          {signOutError ? (
            <SettingsStatusBanner tone="error" title={signOutError} className="mt-4" />
          ) : null}
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(serverToRemove)}
        onOpenChange={(open) => {
          if (!open) setRemoveServerState({ scope: scopeKey, target: null });
        }}
      >
        <AlertDialogContent
          footer={
            <AlertDialogFooter>
              <AlertDialogCancel asChild>
                <Button variant="secondary">Cancel</Button>
              </AlertDialogCancel>
              <Button
                variant="destructive"
                onClick={() => {
                  if (!serverToRemove) return;
                  removeServer(serverToRemove.url);
                  setRemoveServerState({ scope: scopeKey, target: null });
                  notify('Saved Jellyfin server removed', { tone: 'info', persistent: false });
                }}
              >
                Remove server
              </Button>
            </AlertDialogFooter>
          }
        >
          <DialogHeader className="pr-0">
            <AlertDialogTitle className="leading-tight [@media(max-height:360px)]:text-lg [@media(max-height:360px)]:leading-tight">Remove saved server {serverToRemove?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes {serverToRemove?.url} and any cached credentials for that server from this browser.
            </AlertDialogDescription>
          </DialogHeader>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
