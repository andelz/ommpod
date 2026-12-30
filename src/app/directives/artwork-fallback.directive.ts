import { Directive, ElementRef, inject, input } from '@angular/core';

/** Shows other artwork, usually the podcast's, when an image fails to load. */
@Directive({
  selector: 'img[appArtworkFallback]',
  standalone: true,
  host: { '(error)': 'useFallback()' },
})
export class ArtworkFallbackDirective {
  private img = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;

  appArtworkFallback = input<string | undefined>('');

  useFallback(): void {
    const fallback = this.appArtworkFallback();
    // Already showing it: it is broken as well, and retrying would loop.
    if (!fallback || this.img.src === new URL(fallback, document.baseURI).href) return;
    this.img.src = fallback;
  }
}
