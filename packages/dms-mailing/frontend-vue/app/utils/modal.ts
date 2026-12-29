/** Closes a modal through its DMS row callback on success, else emits `success`. */
export function closeModal(
	succeeded: boolean,
	onSuccessCallback: (() => void) | undefined,
	emitSuccess: (succeeded: boolean) => void,
): void {
	if (succeeded && onSuccessCallback) {
		onSuccessCallback()
		return
	}
	emitSuccess(succeeded)
}
