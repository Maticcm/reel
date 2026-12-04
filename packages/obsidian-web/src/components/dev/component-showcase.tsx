'use client';

import { useState, type ReactNode } from 'react';
import { Check, Play, Plus, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogAction
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Combobox } from '@/components/ui/combobox';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from '@/components/ui/select';
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetTitle,
  SheetDescription
} from '@/components/ui/sheet';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { SpringTabs } from '@/components/obsidian/motion-primitives';
import { notify } from '@/components/obsidian/toast-provider';
import { PlayerTimeline } from '@/components/player/player-timeline';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-5 border-t border-white/10 py-8">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}
function QualitySelect({ id = 'showcase-quality' }: { id?: string }) {
  const [value, setValue] = useState('original');
  return (
    <div className="w-full max-w-sm space-y-2">
      <label htmlFor={id} className="text-sm text-text-secondary">
        Streaming quality
      </label>
      <Select value={value} onValueChange={setValue}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="original">Original / Direct Play (up to 120 Mbps)</SelectItem>
          <SelectItem value="4k">4K High (40 Mbps)</SelectItem>
          <SelectItem value="1080">1080p Studio (20 Mbps)</SelectItem>
          <SelectItem value="unavailable" disabled>
            Unavailable quality
          </SelectItem>
          {Array.from({ length: 24 }, (_, i) => (
            <SelectItem key={i} value={`option-${i}`}>
              Quality option {i + 1}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
export function ComponentShowcase() {
  const [checked, setChecked] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [audio, setAudio] = useState('en');
  const [segment, setSegment] = useState('movies');
  const [volume, setVolume] = useState([65]);
  const [time, setTime] = useState(120);
  const [saving, setSaving] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  return (
    <div
      className="mx-auto max-w-5xl px-5 pb-16 pt-24 sm:px-10"
      id="component-showcase-a11y"
      data-testid="component-showcase"
    >
      <header className="mb-10">
        <h1 className="obsidian-type-page">Reel controls</h1>
        <p className="mt-3 max-w-xl text-text-secondary">
          A working reference for the controls that connect your library, discovery, and playback.
          Development only.
        </p>
      </header>
      <Section title="Actions">
        <div className="flex flex-wrap items-center gap-3">
          {(
            [
              'bare',
              'primary',
              'secondary',
              'glass',
              'ghost',
              'destructive',
              'floating',
              'playback'
            ] as const
          ).map((variant) => (
            <Button
              key={variant}
              variant={variant}
              onClick={() => notify(`${variant} action completed`, { tone: 'success' })}
            >
              {variant === 'playback' ? <Play className="size-4" aria-hidden="true" /> : null}
              {variant.charAt(0).toUpperCase() + variant.slice(1)}
            </Button>
          ))}
          <Button
            variant="icon"
            size="icon"
            aria-label="Add to library"
            onClick={() => notify('Added to library', { tone: 'success' })}
          >
            <Plus className="size-5" />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm">Small</Button>
          <Button>Medium</Button>
          <Button size="lg">Large</Button>
          <Button disabled>Unavailable</Button>
          <Button loading>Loading</Button>
          <Button
            loading={saving}
            onClick={async () => {
              setSaving(true);
              await new Promise((resolve) => setTimeout(resolve, 800));
              setSaving(false);
              notify('Preferences saved', { tone: 'success' });
            }}
          >
            Save preferences
          </Button>
          <Button variant="secondary">
            <Check className="size-4 text-success" aria-hidden="true" />
            Saved
          </Button>
        </div>
      </Section>
      <Section title="Selection">
        <div className="grid gap-6 sm:grid-cols-2">
          <QualitySelect />
          <div className="space-y-2">
            <label htmlFor="language-picker" className="text-sm text-text-secondary">
              Audio language
            </label>
            <Combobox
              id="language-picker"
              label="Audio language"
              value={audio}
              onValueChange={setAudio}
              options={[
                { value: 'en', label: 'English' },
                { value: 'sl', label: 'Slovenian' },
                { value: 'de', label: 'German' },
                { value: 'fr', label: 'French' },
                { value: 'xx', label: 'Unavailable language', disabled: true }
              ]}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-8">
          <label className="inline-flex min-h-11 items-center gap-3 text-sm">
            <Checkbox checked={checked} onCheckedChange={(value) => setChecked(value === true)} />
            Include watched titles
          </label>
          <label className="inline-flex min-h-11 items-center gap-3 text-sm">
            <Checkbox checked="indeterminate" />
            Some seasons selected
          </label>
          <label className="inline-flex min-h-11 items-center gap-3 text-sm">
            <Checkbox disabled />
            Unavailable selection
          </label>
          <label className="inline-flex min-h-11 items-center gap-3 text-sm">
            <Switch checked={enabled} onCheckedChange={setEnabled} />
            Auto-play next episode
          </label>
          <label className="inline-flex min-h-11 items-center gap-3 text-sm">
            <Switch disabled />
            Unavailable setting
          </label>
        </div>
        <RadioGroup defaultValue="auto" aria-label="Playback mode" className="flex flex-wrap gap-8">
          {['auto', 'direct', 'compatibility'].map((value) => (
            <label key={value} className="inline-flex min-h-11 items-center gap-3 text-sm">
              <RadioGroupItem value={value} />
              {value}
            </label>
          ))}
        </RadioGroup>
        <SpringTabs
          layoutId="showcase-library"
          activeId={segment}
          onChange={setSegment}
          items={[
            { id: 'movies', label: 'Movies' },
            { id: 'series', label: 'Series' },
            { id: 'music', label: 'Music' }
          ]}
        />
      </Section>
      <Section title="Fields">
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="showcase-search">Search library</label>
            <Input
              id="showcase-search"
              type="search"
              placeholder="Movies, series, music..."
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="showcase-password">Password</label>
            <div className="flex gap-2">
              <Input
                id="showcase-password"
                type={passwordVisible ? 'text' : 'password'}
                autoComplete="current-password"
              />
              <Button
                variant="secondary"
                aria-pressed={passwordVisible}
                onClick={() => setPasswordVisible(!passwordVisible)}
              >
                {passwordVisible ? 'Hide' : 'Show'}
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            <label htmlFor="showcase-error">Server address</label>
            <Input
              id="showcase-error"
              defaultValue="invalid-address"
              aria-invalid="true"
              aria-describedby="showcase-error-message"
            />
            <p id="showcase-error-message" className="text-sm text-error">
              Enter a complete server URL.
            </p>
          </div>
          <div className="space-y-2">
            <label htmlFor="showcase-disabled">Managed by your server</label>
            <Input id="showcase-disabled" disabled value="Read only" />
          </div>
          <div className="space-y-2">
            <label htmlFor="showcase-number">History retention (days)</label>
            <Input
              id="showcase-number"
              type="number"
              min={1}
              max={365}
              defaultValue={180}
              inputMode="numeric"
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="showcase-notes">Playlist description</label>
            <Textarea id="showcase-notes" placeholder="Add a description" />
          </div>
        </div>
      </Section>
      <Section title="Playback">
        <div className="flex max-w-md items-center gap-4">
          <Volume2 className="size-5 shrink-0 text-text-secondary" aria-hidden="true" />
          <Slider
            aria-label="Volume"
            value={volume}
            onValueChange={setVolume}
            max={100}
            step={1}
            aria-valuetext={`${volume[0]} percent`}
          />
          <output className="w-12 text-sm tabular-nums">{volume[0]}%</output>
        </div>
        <Slider aria-label="Unavailable volume" disabled defaultValue={[50]} />
        <Slider aria-label="Preferred range" defaultValue={[20, 75]} />
        <PlayerTimeline
          currentTimeSec={time}
          durationSec={600}
          bufferedRanges={[{ start: 0, end: 350 }]}
          chapters={[]}
          segments={[]}
          onScrubPreview={setTime}
          onScrubCommit={setTime}
        />
      </Section>
      <Section title="Overlays">
        <div className="flex flex-wrap gap-3">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive">Open confirmation</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogTitle>Clear the demonstration queue?</AlertDialogTitle>
              <AlertDialogDescription>
                This only demonstrates confirmation behavior. Your library is unchanged.
              </AlertDialogDescription>
              <div className="mt-6 flex justify-end gap-3">
                <AlertDialogCancel asChild>
                  <Button variant="secondary">Cancel</Button>
                </AlertDialogCancel>
                <AlertDialogAction asChild>
                  <Button
                    variant="destructive"
                    onClick={() => notify('Demonstration queue cleared', { tone: 'success' })}
                  >
                    Clear queue
                  </Button>
                </AlertDialogAction>
              </div>
            </AlertDialogContent>
          </AlertDialog>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Playback preferences</DialogTitle>
                <DialogDescription>
                  Test a selection menu inside a dialog. Escape closes the topmost overlay.
                </DialogDescription>
              </DialogHeader>
              <div className="mt-6">
                <QualitySelect id="dialog-quality" />
              </div>
              <Input aria-label="Dialog notes" className="mt-4" placeholder="Test keyboard focus" />
              <Dialog>
                <DialogTrigger asChild>
                  <Button className="mt-4" variant="secondary">
                    Nested dialog
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogTitle>Nested preferences</DialogTitle>
                  <DialogDescription>Close to return focus to the parent dialog.</DialogDescription>
                  <QualitySelect id="nested-quality" />
                </DialogContent>
              </Dialog>
            </DialogContent>
          </Dialog>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="secondary">Open bottom sheet</Button>
            </SheetTrigger>
            <SheetContent side="bottom">
              <SheetTitle>Queue preferences</SheetTitle>
              <SheetDescription>Touch-friendly controls with safe-area spacing.</SheetDescription>
              <div className="mt-6">
                <QualitySelect id="sheet-quality" />
              </div>
            </SheetContent>
          </Sheet>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="secondary">Open popover</Button>
            </PopoverTrigger>
            <PopoverContent>
              <p className="mb-3 text-sm">Playback volume</p>
              <Slider aria-label="Popover volume" value={volume} onValueChange={setVolume} />
            </PopoverContent>
          </Popover>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary">Library menu</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>Library actions</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => notify('Added to your list', { tone: 'success' })}>
                Add to My List
              </DropdownMenuItem>
              <DropdownMenuItem disabled>Unavailable action</DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => notify('Could not update. Try again.', { tone: 'error' })}
              >
                Show error feedback
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost">Playback help</Button>
            </TooltipTrigger>
            <TooltipContent>Use arrow keys to adjust playback.</TooltipContent>
          </Tooltip>
          <Button variant="ghost" onClick={() => notify('Preferences saved', { tone: 'success' })}>
            Success toast
          </Button>
          <Button
            variant="ghost"
            onClick={() => notify('Unable to save preferences. Try again.', { tone: 'error' })}
          >
            Error toast
          </Button>
        </div>
        <Tabs defaultValue="details">
          <TabsList aria-label="Media information">
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="audio">Audio</TabsTrigger>
            <TabsTrigger value="disabled" disabled>
              Unavailable
            </TabsTrigger>
          </TabsList>
          <TabsContent value="details" className="pt-4 text-sm text-text-secondary">
            Media details panel
          </TabsContent>
          <TabsContent value="audio" className="pt-4 text-sm text-text-secondary">
            Audio information panel
          </TabsContent>
        </Tabs>
      </Section>
    </div>
  );
}
