export interface ShortcutDefinition {
  id: string;
  label: string;
  category: string;
  defaultKeys: string[];
  action: () => void;
  allowInInput?: boolean;
}