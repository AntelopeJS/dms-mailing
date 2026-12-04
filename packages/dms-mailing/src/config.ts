export interface DmsMailingConfig {
  useHtmlRender?: boolean;
  /**
   * The locales every template declared from code must carry. Empty by
   * default: no locale is required beyond the ones a declaration brings.
   */
  locales?: string[];
}

const DEFAULTS: Required<DmsMailingConfig> = {
  useHtmlRender: true,
  locales: [],
};

let current: Required<DmsMailingConfig> = DEFAULTS;

export function setConfig(config: DmsMailingConfig): void {
  current = { ...DEFAULTS, ...config };
}

export function getConfig(): Required<DmsMailingConfig> {
  return current;
}
