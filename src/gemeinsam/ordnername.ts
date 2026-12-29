export const ordnername = (pfad: string) => pfad.split(/[\\/]/).filter(Boolean).pop() ?? pfad
