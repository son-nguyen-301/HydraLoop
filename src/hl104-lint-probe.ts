// HL-104 probe: a floating promise, so lint fails in CI. The next commit removes this file.
export function probe(): void {
  Promise.resolve(1)
}
