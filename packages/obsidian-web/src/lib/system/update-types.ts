export type UpdateMode = 'webhook' | 'git-local' | 'manual';

export type UpdateJobState =
  | 'idle'
  | 'triggering'
  | 'updating'
  | 'restarting'
  | 'succeeded'
  | 'failed';

export interface ReelBuildInfo {
  version: string;
  commitSha: string;
  shortSha: string;
  buildTime: string | null;
  repo: string;
  branch: string;
}

export interface RemoteReleaseInfo {
  tagName: string;
  version: string;
  name: string;
  body: string;
  publishedAt: string | null;
  url: string;
}

export interface RemoteCommitInfo {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  date: string | null;
  url: string;
}

export interface UpdateJobSnapshot {
  id: string | null;
  state: UpdateJobState;
  mode: UpdateMode;
  startedAt: string | null;
  finishedAt: string | null;
  targetVersion: string | null;
  targetSha: string | null;
  message: string | null;
  error: string | null;
  logs: string[];
}

export interface SystemUpdateStatusResponse {
  checkedAt: string;
  mode: UpdateMode;
  canTriggerUpdate: boolean;
  updateAvailable: boolean;
  build: ReelBuildInfo;
  latestRelease: RemoteReleaseInfo | null;
  latestCommit: RemoteCommitInfo | null;
  recentCommits: RemoteCommitInfo[];
  checkError: string | null;
  job: UpdateJobSnapshot;
  manualCommands: {
    dockerCompose: string;
    hostGit: string;
  };
}
