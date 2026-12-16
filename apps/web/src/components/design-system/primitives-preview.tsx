'use client';

import * as React from 'react';
import { MoreHorizontal, Sparkles } from 'lucide-react';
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
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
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

export function PrimitivesPreview() {
  const [checked, setChecked] = React.useState(true);
  const [category, setCategory] = React.useState('dance');
  const [retryClicks, setRetryClicks] = React.useState(0);

  return (
    <TooltipProvider>
      <div className="space-y-10">
        <section className="space-y-4">
          <h2 className="th-h2">Form Controls &amp; Interactive Primitives</h2>
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Inputs, Select &amp; Checkbox</CardTitle>
                <CardDescription>
                  Keyboard-accessible form controls using monochrome borders and focus rings.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="preview-input" className="text-sm font-medium text-foreground">
                    Creator Handle
                  </label>
                  <Input id="preview-input" placeholder="@aria_dancer" />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="preview-category" className="text-sm font-medium text-foreground">
                    Talent Category
                  </label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger id="preview-category">
                      <SelectValue placeholder="Choose a category" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dance">Dance &amp; Choreography</SelectItem>
                      <SelectItem value="music">Singing &amp; Music</SelectItem>
                      <SelectItem value="art">Visual Art &amp; Painting</SelectItem>
                      <SelectItem value="sports">Sports &amp; Athletics</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="preview-bio" className="text-sm font-medium text-foreground">
                    Bio Summary
                  </label>
                  <Textarea
                    id="preview-bio"
                    placeholder="Share your discipline, training, or notable performances..."
                  />
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <Checkbox
                    id="preview-terms"
                    checked={checked}
                    onCheckedChange={(value) => setChecked(value === true)}
                  />
                  <label htmlFor="preview-terms" className="th-body-sm text-foreground">
                    Available for auditions &amp; collaborations
                  </label>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Badges, Avatars, Dialog, Menu &amp; Tooltip</CardTitle>
                <CardDescription>
                  Monochrome UI surfaces with natural-colour creator avatars.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="default">Primary</Badge>
                  <Badge variant="secondary">Secondary</Badge>
                  <Badge variant="outline">Outline</Badge>
                </div>

                <div className="flex items-center gap-4">
                  <Avatar>
                    <AvatarImage
                      src="/samples/color-calibration.svg"
                      alt="Creator avatar natural-colour verification"
                    />
                    <AvatarFallback>TH</AvatarFallback>
                  </Avatar>
                  <Avatar>
                    <AvatarFallback>AK</AvatarFallback>
                  </Avatar>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button type="button" variant="outline" size="sm">
                        Hover / Focus for Tooltip
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Monochrome accessible tooltip</TooltipContent>
                  </Tooltip>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button type="button">Open Dialog</Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Monochrome Dialog</DialogTitle>
                        <DialogDescription>
                          Focus-trapped, Escape-dismissible modal using #FFFFFF background and
                          #E5E5E5 borders.
                        </DialogDescription>
                      </DialogHeader>
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button type="button" variant="outline">
                            Close
                          </Button>
                        </DialogClose>
                        <DialogClose asChild>
                          <Button type="button">Confirm</Button>
                        </DialogClose>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="outline" aria-label="Open menu">
                        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        Menu
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuLabel>Actions</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem>Save post</DropdownMenuItem>
                      <DropdownMenuItem>Share link</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem>Report item</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <Tabs defaultValue="portfolio" className="pt-2">
                  <TabsList>
                    <TabsTrigger value="portfolio">Portfolio</TabsTrigger>
                    <TabsTrigger value="arena">Arena</TabsTrigger>
                    <TabsTrigger value="about">About</TabsTrigger>
                  </TabsList>
                  <TabsContent value="portfolio" className="th-body-sm">
                    Portfolio tab panel using restrained B&amp;W styling.
                  </TabsContent>
                  <TabsContent value="arena" className="th-body-sm">
                    Talent Arena submissions tab panel.
                  </TabsContent>
                  <TabsContent value="about" className="th-body-sm">
                    Creator biography &amp; recognition details.
                  </TabsContent>
                </Tabs>
              </CardContent>
              <CardFooter>
                <span className="th-caption">All interactive primitives powered by Radix UI.</span>
              </CardFooter>
            </Card>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="th-h2">TalentMedia (Natural-Colour Preservation)</h2>
          <div className="grid gap-6 md:grid-cols-2">
            <TalentMedia
              type="image"
              src="/samples/color-calibration.svg"
              alt="Natural colour calibration bands in red, amber, green, and blue"
              aspectRatio="4:3"
              caption="Calibration asset confirming zero grayscale filters or overlays."
              priority
            />
            <TalentMedia
              type="video"
              src=""
              alt="Sample unavailable video fallback demonstration"
              aspectRatio="4:3"
              errorTitle="Video preview placeholder"
              errorMessage="No sample video file bundled; error fallback preserves aspect ratio."
              caption="Media error fallback prevents layout shift within the same 4:3 frame."
            />
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="th-h2">Loading, Skeleton, Empty &amp; Error States</h2>
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Loading &amp; Skeletons</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <LoadingIndicator showLabel label="Loading talent portfolio..." />
                <div className="space-y-2.5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-24 w-full" />
                </div>
              </CardContent>
            </Card>

            <div className="space-y-4">
              <EmptyState
                icon={<Sparkles className="h-5 w-5" />}
                title="No saved items yet"
                description="Bookmark posts or talent profiles to revisit them here."
                action={
                  <Button type="button" size="sm">
                    Browse Talent
                  </Button>
                }
              />
              <ErrorState
                message={`Unable to fetch preview feed (retries: ${retryClicks}).`}
                onRetry={() => setRetryClicks((n) => n + 1)}
              />
            </div>
          </div>
        </section>
      </div>
    </TooltipProvider>
  );
}
