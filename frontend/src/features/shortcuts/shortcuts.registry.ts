import type { ShortcutDefinition } from "./shortcuts.types";

export const shortcuts: ShortcutDefinition[] = [
  {
    id: "play-pause",
    label: "Відтворити / Пауза",
    category: "Playback",
    defaultKeys: ["Space"],
    action: () => {
      // Toggle playback
    },
  },
  {
    id: "undo",
    label: "Скасувати",
    category: "Editing",
    defaultKeys: ["Ctrl", "Z"],
    action: () => {
      // Undo
    },
  },
  {
    id: "save-project",
    label: "Зберегти проєкт",
    category: "Project",
    defaultKeys: ["Ctrl", "S"],
    action: () => {
      // Save
    },
  },
];