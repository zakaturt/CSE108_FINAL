import { useEffect } from "react";

/** Set the browser tab title. Empty text leaves it as is. */
export function useTitle(text) {
  useEffect(() => {
    if (text) document.title = text;
  }, [text]);
}
