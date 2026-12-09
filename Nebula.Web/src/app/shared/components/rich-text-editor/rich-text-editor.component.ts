import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, forwardRef, input, signal, viewChild } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Editor, Extensions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Image } from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { TextAlign } from '@tiptap/extension-text-align';
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';

const lowlight = createLowlight(common);

/**
 * The editor's schema. Exported so a spec can check that what the editor writes survives
 * sanitize-html.ts unchanged (and so stays within the allowlists there and in RichTextSanitizer).
 */
export function richTextEditorExtensions(): Extensions {
  return [
    StarterKit.configure({ codeBlock: false, link: { openOnClick: false } }),
    // allowBase64: insertImage() embeds the picked file as a data: URL. Without it the image shows while
    // editing, but parseHTML skips data: sources, so it vanishes the next time the saved HTML is loaded.
    Image.configure({ allowBase64: true }),
    TableKit.configure({ table: { resizable: true } }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    CodeBlockLowlight.configure({ lowlight }),
  ];
}

export type TextAlignment = 'left' | 'center' | 'right' | 'justify';

/**
 * A Tiptap (MIT) rich-text editor exposed as an Angular form control.
 *
 * Implements ControlValueAccessor, so it drops into [(ngModel)] and reactive forms like a native form
 * control, with no third-party Angular wrapper and no editor assets to host. Content is plain HTML in
 * and out (editor.getHTML() / setContent). Tiptap rebuilds that HTML through its schema, so markup the
 * extensions below don't define (inline colours, fonts, indentation, image placement, table borders and
 * shading, arbitrary divs and spans) is dropped the next time the content is saved.
 *
 * Extensions: StarterKit (bold, italic, underline, strike, code, headings, lists, blockquote, link,
 * history) plus Image (embedded as base64), TableKit, TextAlign and CodeBlockLowlight (code blocks
 * highlighted by lowlight / highlight.js). Toolbar glyphs are Font Awesome icons.
 *
 * The sanitizers (sanitize-html.ts, RichTextSanitizer) must allow the inline CSS and classes these
 * extensions write: text-align, the table's width and min-width, and language-* on code. Adding an
 * extension that writes more means widening both.
 */
@Component({
  selector: 'esa-rich-text-editor',
  standalone: true,
  templateUrl: './rich-text-editor.component.html',
  styleUrls: ['./rich-text-editor.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => RichTextEditorComponent), multi: true }],
})
export class RichTextEditorComponent implements AfterViewInit, OnDestroy, ControlValueAccessor {
  /**
   * Id of the element that names this editor, applied to the contenteditable as aria-labelledby.
   *
   * Tiptap creates the contenteditable itself, so there is no element in this template to hang
   * aria-labelledby on; it goes through editorProps below. Without it the editor is named by
   * ariaLabel.
   *
   * Read once when the editor is constructed: a later change to this input does not reach an
   * existing editor.
   */
  readonly ariaLabelledBy = input<string | null>(null);

  /**
   * What a screen reader calls the editable region when no visible element names it: say what is
   * being edited ("Definition", "Page content"). The default only keeps the textbox from being
   * anonymous. Not used when ariaLabelledBy is given, and read once, like it.
   */
  readonly ariaLabel = input<string>('Rich text');

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');

  public editor?: Editor;

  /** Bumped on every editor transaction so the toolbar's active-state snapshot below recomputes. */
  private readonly editorTick = signal(0);
  protected readonly activeState = computed(() => {
    this.editorTick();
    return {
      bold: this.isActive('bold'),
      italic: this.isActive('italic'),
      underline: this.isActive('underline'),
      strike: this.isActive('strike'),
      heading1: this.isActive('heading', { level: 1 }),
      heading2: this.isActive('heading', { level: 2 }),
      heading3: this.isActive('heading', { level: 3 }),
      bulletList: this.isActive('bulletList'),
      orderedList: this.isActive('orderedList'),
      alignLeft: this.isActive({ textAlign: 'left' }),
      alignCenter: this.isActive({ textAlign: 'center' }),
      alignRight: this.isActive({ textAlign: 'right' }),
      alignJustify: this.isActive({ textAlign: 'justify' }),
      blockquote: this.isActive('blockquote'),
      code: this.isActive('code'),
      codeBlock: this.isActive('codeBlock'),
      link: this.isActive('link'),
      table: this.isActive('table'),
    };
  });

  private value = '';
  private disabled = false;
  private suppressChange = false;
  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  public ngAfterViewInit(): void {
    this.editor = new Editor({
      element: this.host().nativeElement,
      extensions: richTextEditorExtensions(),
      content: this.value,
      editable: !this.disabled,
      onUpdate: ({ editor }) => {
        if (!this.suppressChange) {
          this.onChange(editor.getHTML());
        }
      },
      onTransaction: () => this.editorTick.update((tick) => tick + 1),
      onBlur: () => this.onTouched(),
      editorProps: {
        attributes: this.ariaLabelledBy() ? { 'aria-labelledby': this.ariaLabelledBy() } : { 'aria-label': this.ariaLabel() },
      },
    });
  }

  public ngOnDestroy(): void {
    this.editor?.destroy();
  }

  // --- ControlValueAccessor ---------------------------------------------------------------
  public writeValue(value: string): void {
    this.value = value ?? '';
    if (this.editor && this.editor.getHTML() !== this.value) {
      this.suppressChange = true;
      this.editor.commands.setContent(this.value);
      // setContent leaves the selection at the end of the new content, so before the user had clicked anywhere
      // the toolbar would show whatever the content ends with (a list, say) as active. Start at the top instead.
      this.editor.commands.setTextSelection(0);
      this.suppressChange = false;
    }
  }

  public registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  public registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  public setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.editor?.setEditable(!isDisabled);
  }

  // --- toolbar: inline marks & blocks -----------------------------------------------------
  public isActive(name: string | Record<string, unknown>, attrs?: Record<string, unknown>): boolean {
    return this.editor?.isActive(name as string, attrs) ?? false;
  }

  public toggleBold(): void {
    this.editor?.chain().focus().toggleBold().run();
  }
  public toggleItalic(): void {
    this.editor?.chain().focus().toggleItalic().run();
  }
  public toggleUnderline(): void {
    this.editor?.chain().focus().toggleUnderline().run();
  }
  public toggleStrike(): void {
    this.editor?.chain().focus().toggleStrike().run();
  }
  public toggleCode(): void {
    this.editor?.chain().focus().toggleCode().run();
  }
  public toggleCodeBlock(): void {
    this.editor?.chain().focus().toggleCodeBlock().run();
  }
  public toggleHeading(level: 1 | 2 | 3): void {
    this.editor?.chain().focus().toggleHeading({ level }).run();
  }
  public toggleBulletList(): void {
    this.editor?.chain().focus().toggleBulletList().run();
  }
  public toggleOrderedList(): void {
    this.editor?.chain().focus().toggleOrderedList().run();
  }
  public toggleBlockquote(): void {
    this.editor?.chain().focus().toggleBlockquote().run();
  }
  public setTextAlign(align: TextAlignment): void {
    this.editor?.chain().focus().setTextAlign(align).run();
  }
  public undo(): void {
    this.editor?.chain().focus().undo().run();
  }
  public redo(): void {
    this.editor?.chain().focus().redo().run();
  }

  public setLink(): void {
    const previous = (this.editor?.getAttributes('link')?.href as string) ?? '';
    const url = window.prompt('Link URL', previous);
    if (url === null) {
      return;
    }
    if (url === '') {
      this.editor?.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    this.editor?.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }

  // --- toolbar: image (embeds the selected file as base64; there is no upload endpoint) ----
  public insertImage(): void {
    const input = document.createElement('input');
    input.type = 'file';
    // Only the raster formats the sanitizers keep (RichTextSanitizer, sanitize-html.ts). Any other image type
    // would show in the editor and then be stripped on save.
    input.accept = 'image/png,image/jpeg,image/gif,image/webp';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        return;
      }
      const reader = new FileReader();
      reader.onload = () =>
        this.editor
          ?.chain()
          .focus()
          .setImage({ src: reader.result as string, alt: file.name })
          .run();
      reader.readAsDataURL(file);
    };
    input.click();
  }

  // --- toolbar: tables --------------------------------------------------------------------
  public insertTable(): void {
    this.editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  }
  public addColumnAfter(): void {
    this.editor?.chain().focus().addColumnAfter().run();
  }
  public addRowAfter(): void {
    this.editor?.chain().focus().addRowAfter().run();
  }
  public deleteTable(): void {
    this.editor?.chain().focus().deleteTable().run();
  }
}
