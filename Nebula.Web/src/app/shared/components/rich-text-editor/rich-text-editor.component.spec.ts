import { TestBed } from '@angular/core/testing';
import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';

import { sanitizeHtml } from 'src/app/shared/helpers/sanitize-html';
import { RichTextEditorComponent, richTextEditorExtensions } from './rich-text-editor.component';

/** Loads `html` into a headless editor with the real schema and returns what the editor would save. */
function throughEditor(html: string): string {
  const editor = new Editor({ extensions: richTextEditorExtensions(), content: html });
  try {
    return editor.getHTML();
  } finally {
    editor.destroy();
  }
}

describe('esa-rich-text-editor schema', () => {
  // Anything the editor writes must come back from sanitizeHtml unchanged, or a save would silently
  // lose formatting.
  it('writes nothing the sanitizer strips', () => {
    const saved = throughEditor(
      `<h2 style="text-align: center">Title</h2>` +
        `<p style="text-align: right"><strong>bold</strong> <em>italic</em> <u>underline</u> <s>strike</s> <code>code</code></p>` +
        `<p><a href="https://example.com/" target="_blank">site</a> <a href="mailto:help@example.com">mail</a></p>` +
        `<ul><li><p>one</p></li></ul><ol><li><p>two</p></li></ol>` +
        `<blockquote><p>quote</p></blockquote>` +
        `<pre><code class="language-sql">select 1</code></pre>` +
        `<img src="data:image/png;base64,iVBORw0KGgo=" alt="pasted">` +
        `<table><tbody><tr><th colwidth="120"><p>h</p></th><th colspan="2"><p>h</p></th></tr><tr><td><p>a</p></td><td><p>b</p></td><td><p>c</p></td></tr></tbody></table>`
    );

    // Guard against a vacuous pass: the alignment, column widths and code-block class did make it through the editor.
    expect(saved).toContain(`style="text-align: center;"`);
    expect(saved).toContain(`<col style="width: 120px;">`);
    expect(saved).toContain(`class="language-sql"`);
    expect(saved).toContain(`<img src="data:image/png;base64,iVBORw0KGgo=" alt="pasted">`);
    // The one rewrite: the sanitizer sets every targeted link's rel to "noopener noreferrer" (the server does the same on save).
    expect(sanitizeHtml(saved)).toBe(saved.replaceAll(`rel="noopener noreferrer nofollow"`, `rel="noopener noreferrer"`));
  });

  // The custom rich text and field definitions in a development copy of the database use only p, ul/li,
  // strong and i. All of it survives: i becomes em, and list items gain the paragraph the schema wraps
  // their text in.
  it('keeps simple stored markup', () => {
    const saved = throughEditor(`<p>Flow in <i>cubic feet per second</i>, from <strong>USGS</strong>.</p><ul><li>one</li><li>two</li></ul>`);

    expect(saved).toBe(`<p>Flow in <em>cubic feet per second</em>, from <strong>USGS</strong>.</p><ul><li><p>one</p></li><li><p>two</p></li></ul>`);
  });

  it('opens links in a new tab', () => {
    const saved = throughEditor(`<p><a title="Example" href="https://example.com/">site</a></p>`);

    expect(saved).toBe(`<p><a target="_blank" rel="noopener noreferrer nofollow" href="https://example.com/" title="Example">site</a></p>`);
  });

  // What an editor loses when content written with TinyMCE is opened and saved again.
  it('drops the inline styles TinyMCE wrote and the editor does not, keeping underline as <u>', () => {
    const saved = throughEditor(`<p style="padding-left: 40px; color: red;"><span style="font-family: serif; text-decoration: underline;">x</span></p>`);

    expect(saved).toBe(`<p><u>x</u></p>`);
  });

  it('drops table borders, cell shading and image placement that TinyMCE wrote', () => {
    const saved = throughEditor(
      `<table style="border-collapse: collapse; width: 100%;" border="1"><tbody><tr><td style="width: 50%; background-color: rgb(236, 240, 241); padding: 8px;">a</td></tr></tbody></table>` +
        `<p><img style="float: right; margin-left: 10px;" src="https://example.com/x.png" alt="x" width="120" height="80"></p>`
    );

    // The table keeps its cells and takes the editor's own column sizing. The image keeps its source, alt text and
    // size, loses its placement, and becomes a block of its own (the paragraph it sat in is left empty).
    expect(saved).toBe(
      `<table style="min-width: 25px;"><colgroup><col style="min-width: 25px;"></colgroup><tbody><tr><td><p>a</p></td></tr></tbody></table>` +
        `<p></p><img src="https://example.com/x.png" alt="x" width="120" height="80">`
    );
    expect(sanitizeHtml(saved)).toBe(saved);
  });
});

describe('esa-rich-text-editor', () => {
  /** The editor's editable region, as a screen reader meets it. */
  function editable(inputs: Record<string, string>): HTMLElement {
    const fixture = TestBed.createComponent(RichTextEditorComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('[contenteditable]');
  }

  it('names its editable region when nothing else does', () => {
    const region = editable({});

    expect(region.getAttribute('role')).toBe('textbox');
    expect(region.getAttribute('aria-label')).toBe('Rich text');
  });

  it('takes the name a page gives it', () => {
    expect(editable({ ariaLabel: 'Definition' }).getAttribute('aria-label')).toBe('Definition');
  });

  it('is named by a visible label when given one, and by that alone', () => {
    const region = editable({ ariaLabelledBy: 'definition-heading' });

    expect(region.getAttribute('aria-labelledby')).toBe('definition-heading');
    expect(region.hasAttribute('aria-label')).toBe(false);
  });
});
