// The browser version only serves the preview used while developing: it forgets everything with the tab.
export const read = async (key: string, _locked: boolean) => sessionStorage.getItem(key)
export const write = async (key: string, value: string, _locked: boolean) =>
  sessionStorage.setItem(key, value)
export const remove = async (key: string) => sessionStorage.removeItem(key)
