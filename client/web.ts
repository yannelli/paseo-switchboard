import { Platform } from "react-native";

// This plugin typechecks without the DOM library. Declare only what this module uses.
type Key = {
  key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; defaultPrevented: boolean;
  isComposing: boolean; repeat: boolean; preventDefault(): void;
  target: { tagName?: string; isContentEditable?: boolean } | null;
};
declare const window: {
  addEventListener(name: "keydown", listener: (e: Key) => void): void;
  removeEventListener(name: "keydown", listener: (e: Key) => void): void;
};

export function shortcuts(handle: (key: string) => boolean): (() => void) | undefined {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  const listener = (e: Key) => {
    if (e.defaultPrevented || e.isComposing || e.repeat || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key !== "Escape" && (e.target?.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName ?? ""))) return;
    if (handle(e.key.toLowerCase())) e.preventDefault();
  };
  window.addEventListener("keydown", listener);
  return () => window.removeEventListener("keydown", listener);
}
