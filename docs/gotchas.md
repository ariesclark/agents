# Gotchas

What writing hooks modules (function hooks) taught, for the plugins here that have one. Each was
verified by running it.

## Loading and checking

- **`$` may not cross an import.** `claude plugin validate` refuses a module that passes `$` to a
  function in another file: it is followed only into a function declared in the same file, and is
  always spelled `$.noun.event(...)` at the call site. Such a module registers no hooks and says
  nothing, so everything touching `$` lives in `register.tsx`.
- **A hooks module imports only its own files and `claude-code`.** No bare specifier resolves.
  Vendoring a bundle and importing it by relative path is the only way to use a library.
- **`claude plugin test` is not in `--help`**, and answers `unknown command` without
  `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS=1`. It must be given the plugin root, and runs every
  `*.test.ts` under it with no Node modules.
- **oxfmt rewrites escape sequences into raw control bytes.** `\u001b` in a string becomes a
  literal ESC in the source. Build control characters with `String.fromCodePoint`.

## Calls on `$`

- **A hook on a `$` call returns `{ value }` or `{ deny }`, not the bare value.**
  `on("model.complete", () => "text")` is refused.
- **A render hook may call the model, but must not await it.** `ui.render` is cached per props and
  viewport width, so a resize would run it again and the first paint would wait. Send the request
  detached and redraw when it lands.
- **`$.store` is the plugin's, not the session's.** Two sessions read and write the same keys, so
  put the session id in any key that belongs to one.
- **`$.ui.invalidate("ui.render")` throws away every cached render in the session.** A `Client` has
  `setState`, which repaints one instance and is dropped with it, but cannot draw an image.

## Render trees

- **Children sit beside props, as a list:** `{ type, props?, children? }`. `children` inside
  `props`, or a bare string, is refused.
- **One refused element costs the whole tree.** `Code` with `format: "diff"` refuses a hunk whose
  header miscounts its lines, and the engine then draws its own version of everything. Check
  generated content before handing it to a strict element.
- **A `Button` takes a click anywhere, but a `hotkey` only where the site honours one**, such as the
  `AbovePrompt` band.

## Tests

- **The test kit cannot set a plugin's own options.** `$.config.set` is refused, so a `userConfig`
  field cannot be exercised from a test.
- **`children` is absent on a leaf.** A walker that recurses into it hangs with no output.
- **Collecting `Text` children misses `Code` and `Markdown`.** Assert on the elements' props, and
  break the guard on purpose to prove the test catches it.
