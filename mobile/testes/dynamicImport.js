// Jest takes `import()` only in ES modules, and one of the web's tests uses it. This asks Babel's CommonJS plugin to
// write it as a `require` too, as it does with the other imports.
module.exports = () => ({
  pre() {
    this.file.set('@babel/plugin-proposal-dynamic-import', true)
  }
})
