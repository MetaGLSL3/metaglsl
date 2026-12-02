// Entry of the CodeMirror 6 bundle used by the admin (window.CM)
export { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor, rectangularSelection, crosshairCursor, highlightSpecialChars } from '@codemirror/view';
export { EditorState, Compartment } from '@codemirror/state';
export { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from '@codemirror/commands';
export { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
export { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
export { lintGutter, setDiagnostics } from '@codemirror/lint';
export { StreamLanguage, foldGutter, foldKeymap, foldService, indentOnInput, bracketMatching, syntaxHighlighting, HighlightStyle, indentUnit } from '@codemirror/language';
export { shader } from '@codemirror/legacy-modes/mode/clike';
export { tags } from '@lezer/highlight';
