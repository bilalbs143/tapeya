import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

/**
 * Sets the document title from Angular route `title` or deepest `data.title`,
 * with a" | Tapeya" suffix.
 */
/** Provided via `app.config` as `TitleStrategy` — not root. */
// eslint-disable-next-line @angular-eslint/use-injectable-provided-in -- router TitleStrategy override
@Injectable()
export class TapeyaTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  public override updateTitle(snapshot: RouterStateSnapshot): void {
    let pageTitle = this.buildTitle(snapshot);

    if (!pageTitle) {
      let leaf = snapshot.root;
      while (leaf.firstChild) {
        leaf = leaf.firstChild;
      }

      // Leaf → root: first (deepest) data.title wins.
      let route: typeof leaf | null = leaf;
      while (route) {
        const dataTitle = route.data['title'];
        if (typeof dataTitle === 'string' && dataTitle !== '') {
          pageTitle = dataTitle;
          break;
        }
        route = route.parent;
      }
    }

    this.title.setTitle(pageTitle ? `${pageTitle} | Tapeya` : 'Tapeya | Backoffice');
  }
}
