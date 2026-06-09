interface EmailResult {
  success: boolean
  message?: string
  error?: string
}

function deprecatedResult(): EmailResult {
  return {
    success: false,
    error:
      "Legacy client-side email sending has been removed. Use the Google-backed Cloud Functions mail flows instead.",
  }
}

export async function sendTestEmail(_recipientEmail: string, _senderName = "1Stop System"): Promise<EmailResult> {
  return deprecatedResult()
}

export async function sendEmail(
  _recipientEmail: string,
  _subject: string,
  _message: string,
  _senderName = "1Stop System",
): Promise<EmailResult> {
  return deprecatedResult()
}
