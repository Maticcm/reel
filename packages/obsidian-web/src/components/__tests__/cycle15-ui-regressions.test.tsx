import { render, screen } from '@testing-library/react';
import { BaseItemKind, MediaStreamType } from '@jellyfin/sdk/lib/generated-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MediaInfoSheet } from '@/components/media/media-info-sheet';
import { useUiStore } from '@/store/ui-store';

describe('Cycle 15 UI regressions (BH-56)', () => {
  beforeEach(() => {
    useUiStore.setState({ quickInfoItem: null });
  });

  afterEach(() => {
    useUiStore.setState({ quickInfoItem: null });
  });

  it('BH-56: MediaInfoSheet formats MB/GB file sizes cleanly, guards non-finite values, and omits missing video bitrate separators', () => {
    useUiStore.setState({
      quickInfoItem: {
        Id: 'vid-56',
        Name: 'Sample Clip',
        Type: BaseItemKind.Episode,
        MediaSources: [
          {
            Id: 'src-56',
            Container: 'mkv',
            Bitrate: Number.POSITIVE_INFINITY,
            Size: 12_582_912, // 12.0 MB
            MediaStreams: [
              {
                Index: 0,
                Type: MediaStreamType.Video,
                DisplayTitle: '1080p HEVC SDR',
                Width: 1920,
                Height: 1080,
                Codec: 'hevc',
                VideoRange: 'SDR'
              }
            ]
          }
        ]
      }
    });

    const { rerender } = render(<MediaInfoSheet />);

    expect(screen.getByText('Sample Clip')).toBeInTheDocument();
    expect(screen.getByText('12.0 MB')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();

    const videoMeta = screen.getByText('1920×1080 · HEVC · SDR');
    expect(videoMeta).toBeInTheDocument();
    expect(videoMeta.textContent).not.toContain('—');

    // Non-finite negative size also renders as em-dash rather than NaN/-Infinity GB
    useUiStore.setState({
      quickInfoItem: {
        Id: 'vid-56b',
        Name: 'Corrupt Meta Clip',
        Type: BaseItemKind.Movie,
        MediaSources: [
          {
            Id: 'src-56b',
            Container: 'mp4',
            Bitrate: 4_500_000,
            Size: Number.NaN,
            MediaStreams: []
          }
        ]
      }
    });
    rerender(<MediaInfoSheet />);

    expect(screen.getByText('4.5 Mbps')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
