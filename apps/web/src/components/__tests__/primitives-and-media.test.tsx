import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TalentMedia } from '@/components/media/talent-media';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingIndicator } from '@/components/ui/spinner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

describe('Monochrome UI Primitives', () => {
  it('renders Button variants and supports asChild', () => {
    render(
      <div>
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
        <Button asChild>
          <a href="/arena">Arena Link</a>
        </Button>
      </div>,
    );

    expect(screen.getByRole('button', { name: 'Primary' })).toHaveClass('bg-primary');
    expect(screen.getByRole('button', { name: 'Secondary' })).toHaveClass('bg-secondary');
    expect(screen.getByRole('button', { name: 'Outline' })).toHaveClass('border-border');
    expect(screen.getByRole('button', { name: 'Ghost' })).toHaveClass('hover:bg-muted');
    expect(screen.getByRole('link', { name: 'Arena Link' })).toHaveAttribute('href', '/arena');
  });

  it('renders Input, Textarea, Select, and toggles Checkbox via keyboard/click', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <Input aria-label="Handle" placeholder="@creator" />
        <Textarea aria-label="Bio" placeholder="Tell your story" />
        <Checkbox aria-label="Accept rules" />
        <Select defaultValue="dance">
          <SelectTrigger aria-label="Category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="dance">Dance</SelectItem>
            <SelectItem value="music">Music</SelectItem>
          </SelectContent>
        </Select>
      </div>,
    );

    const input = screen.getByLabelText('Handle');
    await user.type(input, '@aria');
    expect(input).toHaveValue('@aria');

    const bio = screen.getByLabelText('Bio');
    await user.type(bio, 'Contemporary dancer');
    expect(bio).toHaveValue('Contemporary dancer');

    const checkbox = screen.getByRole('checkbox', { name: 'Accept rules' });
    expect(checkbox).toHaveAttribute('aria-checked', 'false');
    checkbox.focus();
    await user.keyboard(' ');
    expect(checkbox).toHaveAttribute('aria-checked', 'true');

    expect(screen.getByRole('combobox', { name: 'Category' })).toHaveTextContent('Dance');
  });

  it('renders Card, Badge, Avatar, LoadingIndicator, Skeleton, EmptyState, and ErrorState', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <div>
        <Card>
          <CardHeader>
            <CardTitle>Title</CardTitle>
            <CardDescription>Description</CardDescription>
          </CardHeader>
          <CardContent>
            <Badge>Featured</Badge>
            <Avatar>
              <AvatarImage src="/samples/color-calibration.svg" alt="Creator" />
              <AvatarFallback>CR</AvatarFallback>
            </Avatar>
          </CardContent>
          <CardFooter>Footer</CardFooter>
        </Card>
        <LoadingIndicator label="Loading items" />
        <Skeleton data-testid="skeleton-box" className="h-4 w-20" />
        <EmptyState title="Nothing here" description="Check back soon." />
        <ErrorState message="Request failed" onRetry={onRetry} />
      </div>,
    );

    expect(screen.getByText('Featured')).toBeInTheDocument();
    expect(screen.getByText('CR')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading items');
    expect(screen.getByTestId('skeleton-box')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Nothing here')).toBeInTheDocument();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Request failed');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('supports keyboard-accessible Dialog, DropdownMenu, Tabs, and Tooltip', async () => {
    const user = userEvent.setup();

    render(
      <TooltipProvider>
        <div>
          <Dialog>
            <DialogTrigger asChild>
              <Button>Open Modal</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogTitle>Modal Heading</DialogTitle>
              <DialogDescription>Modal body</DialogDescription>
            </DialogContent>
          </Dialog>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button>Open Menu</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem>Save</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Tabs defaultValue="one">
            <TabsList>
              <TabsTrigger value="one">Tab One</TabsTrigger>
              <TabsTrigger value="two">Tab Two</TabsTrigger>
            </TabsList>
            <TabsContent value="one">First content</TabsContent>
            <TabsContent value="two">Second content</TabsContent>
          </Tabs>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button>Info</Button>
            </TooltipTrigger>
            <TooltipContent>Helpful tip</TooltipContent>
          </Tooltip>
        </div>
      </TooltipProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Open Modal' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open Menu' }));
    expect(screen.getByRole('menuitem', { name: 'Save' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    const tabTwo = screen.getByRole('tab', { name: 'Tab Two' });
    await user.click(tabTwo);
    expect(screen.getByText('Second content')).toBeVisible();
  });
});

describe('TalentMedia (Natural-Colour Media Component)', () => {
  it('renders image with natural colours preserved (filter: none), aspect ratio, and caption', () => {
    render(
      <TalentMedia
        type="image"
        src="/samples/color-calibration.svg"
        alt="Vibrant stage dance performance"
        aspectRatio="4:3"
        caption="Dance showcase photo"
      />,
    );

    const img = screen.getByRole('img', { name: 'Vibrant stage dance performance' });
    expect(img).toHaveClass('talent-media');
    expect(img).toHaveStyle({ filter: 'none' });
    expect(img.className).not.toContain('grayscale');

    fireEvent.load(img);
    expect(img).toHaveClass('opacity-100');
    expect(screen.getByText('Dance showcase photo')).toBeInTheDocument();
  });

  it('renders video with accessible controls and preserves natural colours (filter: none)', () => {
    render(
      <TalentMedia
        type="video"
        src="https://res.cloudinary.com/demo/video/upload/sample.mp4"
        poster="/samples/color-calibration.svg"
        alt="Guitar audition performance"
        aspectRatio="16:9"
      />,
    );

    const video = screen.getByLabelText('Guitar audition performance');
    expect(video.tagName.toLowerCase()).toBe('video');
    expect(video).toHaveAttribute('controls');
    expect(video).toHaveAttribute('poster', '/samples/color-calibration.svg');
    expect(video).toHaveClass('talent-media');
    expect(video).toHaveStyle({ filter: 'none' });

    fireEvent.loadedData(video);
    expect(video).toHaveClass('opacity-100');
  });

  it('shows accessible error fallback when media fails to load and allows retry', async () => {
    const user = userEvent.setup();
    render(
      <TalentMedia
        type="image"
        src="https://example.com/broken.jpg"
        alt="Broken artwork"
        aspectRatio="1:1"
      />,
    );

    const img = screen.getByRole('img', { name: 'Broken artwork' });
    fireEvent.error(img);

    expect(screen.getByRole('status')).toHaveTextContent('Image unavailable');
    const retryBtn = screen.getByRole('button', { name: 'Retry' });
    await user.click(retryBtn);
    expect(screen.getByRole('img', { name: 'Broken artwork' })).toBeInTheDocument();
  });
});
