import type { FormFlowControlModel } from '../../components/form/flow/form-flow.types';

export interface FormFlowControlContext {
  control: FormFlowControlModel;
  value: unknown;
  stringArrayValue: readonly string[];
  disabled: boolean;
  enabled: boolean;
  change: (value: unknown) => void;
  touch: () => void;
  changeEnabled: (enabled: boolean) => void;
}
