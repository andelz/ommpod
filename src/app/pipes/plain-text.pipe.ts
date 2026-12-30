import { Pipe, PipeTransform } from '@angular/core';

const BLOCKS = 'p, div, ul, ol, h1, h2, h3, h4, h5, h6, blockquote';

/**
 * Show notes as readable text. Many feeds put HTML in the description; this
 * drops the tags and keeps the paragraphs and line breaks. Text without tags
 * keeps its own line breaks.
 */
@Pipe({ name: 'plainText', standalone: true })
export class PlainTextPipe implements PipeTransform {
  transform(value: string): string {
    // DOMParser documents are inert: no scripts run and no images load.
    const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html').body;
    let body = parse(value);
    if (body.children.length === 0) return body.textContent!.trim();

    // Line breaks in the source mean nothing next to block markup.
    if (body.querySelector(`${BLOCKS}, br, li`)) body = parse(value.replace(/\s+/g, ' '));
    body.querySelectorAll('script, style').forEach(el => el.remove());
    body.querySelectorAll('br').forEach(el => el.replaceWith('\n'));
    body.querySelectorAll('li').forEach(el => {
      el.prepend('• ');
      el.append('\n');
    });
    body.querySelectorAll(BLOCKS).forEach(el => {
      el.before('\n\n');
      el.after('\n\n');
    });
    return body.textContent!
      .replace(/[ \t]*\n[ \t]*/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
}
