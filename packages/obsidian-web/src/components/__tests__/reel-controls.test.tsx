import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Slider } from '@/components/ui/slider';
import { PlayerTimeline } from '@/components/player/player-timeline';

describe('Reel control behavior', () => {
  it('preserves the accessible label and blocks duplicate submissions while loading', () => {
    const click = vi.fn();
    const { rerender } = render(
      <Button loading onClick={click}>
        Save preferences
      </Button>
    );
    const button = screen.getByRole('button', { name: 'Save preferences' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(button);
    expect(click).not.toHaveBeenCalled();
    rerender(<Button onClick={click}>Save preferences</Button>);
    fireEvent.click(button);
    expect(click).toHaveBeenCalledOnce();
  });
  it('blocks disabled asChild link activation', () => {
    const click = vi.fn();
    render(
      <Button asChild disabled>
        <a href="https://example.com/watch/1" onClick={click}>
          Play
        </a>
      </Button>
    );
    fireEvent.click(screen.getByRole('link', { name: 'Play' }));
    expect(click).not.toHaveBeenCalled();
  });
  it('supports mixed checkboxes and disabled selection', () => {
    const change = vi.fn();
    const { rerender } = render(
      <Checkbox aria-label="Seasons" checked="indeterminate" onCheckedChange={change} />
    );
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-checked', 'mixed');
    fireEvent.click(screen.getByRole('checkbox'));
    expect(change).toHaveBeenCalledWith(true);
    change.mockClear();
    rerender(<Checkbox aria-label="Seasons" disabled onCheckedChange={change} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(change).not.toHaveBeenCalled();
  });
  it('renders each range thumb and exposes values on the actual slider elements', () => {
    render(<Slider aria-label="Quality range" defaultValue={[20, 80]} />);
    expect(screen.getByRole('slider', { name: 'Quality range 1' })).toHaveAttribute(
      'aria-valuenow',
      '20'
    );
    expect(screen.getByRole('slider', { name: 'Quality range 2' })).toHaveAttribute(
      'aria-valuenow',
      '80'
    );
  });
  it('does not commit canceled pointer coordinates as a seek', () => {
    const commit = vi.fn();
    render(
      <PlayerTimeline
        currentTimeSec={30}
        durationSec={100}
        bufferedRanges={[]}
        chapters={[]}
        segments={[]}
        onScrubPreview={vi.fn()}
        onScrubCommit={commit}
      />
    );
    const timeline = screen.getByRole('slider');
    timeline.setPointerCapture = vi.fn();
    timeline.hasPointerCapture = vi.fn(() => false);
    fireEvent.pointerDown(timeline, { pointerId: 1, clientX: 200, pointerType: 'touch' });
    fireEvent.pointerCancel(timeline, { pointerId: 1, clientX: 500 });
    expect(commit).toHaveBeenCalledWith(30);
  });
});
