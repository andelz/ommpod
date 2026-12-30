import { PlainTextPipe } from './plain-text.pipe';

describe('PlainTextPipe', () => {
  const text = (value: string) => new PlainTextPipe().transform(value);

  it('drops tags and keeps paragraphs, breaks and list items', () => {
    expect(text('<p>One <a href="https://example.test">link</a></p>\n<p>Two<br>three</p>')).toBe(
      'One link\n\nTwo\nthree',
    );
    expect(text('<ul>\n<li>a</li>\n<li>b</li>\n</ul>')).toBe('• a\n• b');
  });

  it('keeps the line breaks of plain text and decodes entities', () => {
    expect(text('One\nTwo &amp; 1 < 2')).toBe('One\nTwo & 1 < 2');
    expect(text('One\n<b>Two</b>')).toBe('One\nTwo');
  });

  it('leaves out scripts', () => {
    expect(text('<p>Hi</p><script>alert(1)</script>')).toBe('Hi');
  });
});
