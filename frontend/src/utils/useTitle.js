import { useEffect } from "react";

/**
 * Sets the browser tab title. An empty text leaves the title alone, so a page
 * can keep the title that another part of the app set.
 */
export function useTitle(text) {
  useEffect(() => {
    if (text) document.title = text;
  }, [text]);
}
