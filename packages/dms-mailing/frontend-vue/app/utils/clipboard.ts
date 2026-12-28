/**
 * Hands `text` to the browser's own copy, which needs no focus. The event is
 * the proof: `execCommand` answers false in WebKit after a copy that worked.
 */
function copyByEvent(text: string): boolean {
	let isWritten = false
	const write = (event: ClipboardEvent): void => {
		if (!event.clipboardData) return
		event.clipboardData.setData('text/plain', text)
		event.preventDefault()
		isWritten = true
	}
	document.addEventListener('copy', write, { capture: true })
	try {
		document.execCommand('copy')
	} finally {
		document.removeEventListener('copy', write, { capture: true })
	}
	return isWritten
}

/**
 * Copies `text`, and tells whether the browser took it. Browsers leave the
 * clipboard API out over plain http, and may refuse it: the `copy` event takes
 * over. A hidden field would not do, as a drawer's focus trap takes the focus
 * back from it and the browser then copies nothing.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text)
		return true
	} catch {
		return copyByEvent(text)
	}
}
