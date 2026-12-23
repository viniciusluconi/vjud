// What animates on the iPhone runs away from the rest of the JavaScript, in functions called worklets. One that calls
// a function which is not a worklet closes the app, and neither the other tests nor the browser show it.
const fs = require('fs')
const path = require('path')
const { parseSync, traverse } = require('@babel/core')

const SRC = path.resolve(__dirname, '../src')

const files = (folder) =>
  fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(folder, entry.name)
    if (entry.isDirectory()) return files(name)
    return /\.tsx?$/.test(name) && !/\.(test|web|generated)\./.test(name) ? [name] : []
  })

const parsed = new Map()
function read(file) {
  if (!parsed.has(file)) {
    const ast = parseSync(fs.readFileSync(file, 'utf8'), {
      filename: file,
      configFile: false,
      babelrc: false,
      parserOpts: { plugins: ['typescript', 'jsx'] }
    })
    let scope
    traverse(ast, { Program: (program) => void (scope = program.scope) })
    parsed.set(file, { ast, scope })
  }
  return parsed.get(file)
}

/** locate finds the file of an import of ours. Nothing for a library, whose functions are worklets when they can be. */
function locate(from, source) {
  const base = source.startsWith('@/')
    ? path.join(SRC, source.slice(2))
    : source.startsWith('.')
      ? path.resolve(path.dirname(from), source)
      : undefined
  if (!base) return undefined
  return ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((end) => base + end).find(fs.existsSync)
}

const says = (node, words) => node?.directives?.some(({ value }) => value.value === words)
const isFunction = (node) => /Function/.test(node?.type ?? '')

/** plain tells that a name is a function of ours that is not a worklet. */
function plain(file, name, scope) {
  const binding = scope.getBinding(name)
  if (!binding) return false
  const { path: found } = binding
  if (found.parentPath?.isImportDeclaration()) {
    const target = locate(file, found.parent.source.value)
    const { imported } = found.node
    if (!target || !imported) return false
    const own = read(target).scope
    return own.hasBinding(imported.name) && plain(target, imported.name, own)
  }
  const value = found.isVariableDeclarator() ? found.node.init : found.node
  return isFunction(value) && !says(value.body, 'worklet')
}

/** ours tells that a name comes from another file of the app, such as `haptics`. */
function ours(file, name, scope) {
  const found = scope.getBinding(name)?.path
  return Boolean(
    found?.parentPath?.isImportDeclaration() && locate(file, found.parent.source.value)
  )
}

// The functions these take run in the animation.
const HOOKS =
  /^use(AnimatedStyle|AnimatedProps|DerivedValue|AnimatedReaction|AnimatedScrollHandler|FrameCallback)$/
const RUNNERS = /^(runOnUI|scheduleOnUI|withTiming|withSpring|withDecay)$/
const GESTURE_HOOK = /^use\w+Gesture$/
const GESTURE = /^on(Begin|Start|Update|Change|End|Finalize|Touches\w+)$/

function isWorklet(found) {
  if (says(found.node.body, 'worklet')) return true
  const holder = found.parentPath
  const call = holder.isObjectProperty() ? holder.parentPath.parentPath : holder
  if (!call.isCallExpression()) return false
  const { callee } = call.node
  if (callee.type === 'Identifier') {
    // A gesture can also be told to stay with the rest of the JavaScript.
    if (GESTURE_HOOK.test(callee.name)) return !/runOnJS: true/.test(holder.parentPath.toString())
    return HOOKS.test(callee.name) || RUNNERS.test(callee.name)
  }
  return (
    callee.type === 'MemberExpression' &&
    GESTURE.test(callee.property.name ?? '') &&
    /Gesture\.|use\w*Gesture/.test(call.toString())
  )
}

test('what animates only calls what can run there', () => {
  const wrong = []
  let seen = 0
  for (const file of files(SRC)) {
    if (!/reanimated|gesture-handler|worklet/.test(fs.readFileSync(file, 'utf8'))) continue
    traverse(read(file).ast, {
      Function(found) {
        if (!isWorklet(found)) return
        seen++
        found.traverse({
          CallExpression({ node, scope }) {
            const { callee, loc } = node
            const { name } = callee.type === 'MemberExpression' ? callee.object : callee
            if (!name) return
            const isWrong =
              callee.type === 'MemberExpression'
                ? ours(file, name, scope)
                : plain(file, name, scope)
            if (isWrong) wrong.push(`${path.relative(SRC, file)}:${loc.start.line} ${name}`)
          },
          // Something to draw does not go to the other side either.
          JSXElement({ node }) {
            wrong.push(`${path.relative(SRC, file)}:${node.loc.start.line} JSX`)
          },
          ReferencedIdentifier({ node, scope }) {
            const from = scope.getBinding(node.name)?.path
            if (from?.isVariableDeclarator() && /^JSX/.test(from.node.init?.type)) {
              wrong.push(`${path.relative(SRC, file)}:${node.loc.start.line} ${node.name}`)
            }
          }
        })
      }
    })
  }
  expect(seen).toBeGreaterThan(20)
  expect([...new Set(wrong)]).toEqual([])
})
