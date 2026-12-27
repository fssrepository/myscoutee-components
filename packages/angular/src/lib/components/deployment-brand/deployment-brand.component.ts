import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Input,
  inject
} from '@angular/core';

import { UI_BRANDING } from '../../foundation/branding/branding';
import type { UiBranding as DeploymentBrandingDto } from '../../foundation/branding/branding';

interface DeploymentBrandRenderModel {
  readonly branding: DeploymentBrandingDto;
  readonly inlineLogo: boolean;
  readonly beforeLogo: string;
  readonly afterLogo: string;
}

@Component({
  selector: 'app-deployment-brand',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './deployment-brand.component.html',
  styleUrl: '../../../../../common/src/lib/components/deployment-brand/app-deployment-brand.scss'
})
export class DeploymentBrandComponent {
  private readonly branding = inject(UI_BRANDING);
  @Input() ariaLabel: string | null = null;

  protected readonly renderModel = computed<DeploymentBrandRenderModel>(() => {
    const branding = this.branding();
    const characters = Array.from(branding.productName);
    const index = branding.logoCharacterIndex ?? 0;
    const inlineLogo = Boolean(branding.logoUrl.trim()) && index >= 0;
    return {
      branding,
      inlineLogo,
      beforeLogo: inlineLogo
        ? characters.slice(0, index).join('')
        : branding.productName,
      afterLogo: inlineLogo
        ? characters.slice(index + 1).join('')
        : ''
    };
  });
}
