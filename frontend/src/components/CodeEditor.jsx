import CodeMirror from "@uiw/react-codemirror";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { oneDark } from "@codemirror/theme-one-dark";
import { useTheme } from "../theme.jsx";

const languages = {
  html: () => html(),
  css: () => css(),
  js: () => javascript(),
  python: () => python(),
};

export default function CodeEditor({ value, onChange, language }) {
  const { theme } = useTheme();
  const makeLanguage = languages[language] || languages.html;
  return (
    <div className="editor-wrap">
      <CodeMirror
        value={value}
        height="320px"
        theme={theme === "dark" ? oneDark : "light"}
        extensions={[makeLanguage()]}
        onChange={onChange}
        basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true }}
      />
    </div>
  );
}