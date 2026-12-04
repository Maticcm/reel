import { ReelLogo, type ReelLogoProps } from '@/components/brand/reel-logo';

export { ReelLogo, type ReelLogoProps };
export type ObsidianLogoProps = ReelLogoProps;

/**
 * Backward-compatible alias preserved for internal imports; renders the Reel brand mark.
 */
export function ObsidianLogo(props: ObsidianLogoProps) {
  return <ReelLogo {...props} />;
}
