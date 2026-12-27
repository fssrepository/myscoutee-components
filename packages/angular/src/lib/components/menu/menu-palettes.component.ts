import { ChangeDetectionStrategy, Component, Pipe, PipeTransform, ViewEncapsulation } from '@angular/core';

import type { AppMenuPalette } from '../../../../../common/src/lib/components/menu/menu.types';

@Pipe({ name: 'menuPalette', standalone: true })
export class MenuPalettePipe implements PipeTransform {
  transform(palette: AppMenuPalette | null | undefined): string {
    return `app-menu__palette--${palette ?? 'default'}`;
  }
}

// Angular installs this stylesheet once, including when both menu renderers exist.
@Component({
  selector: 'app-menu-palettes',
  standalone: true,
  template: '',
  styleUrl: '../../../../../common/src/lib/components/menu/app-menu-palettes.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: none', 'aria-hidden': 'true' }
})
export class MenuPalettesComponent {}
