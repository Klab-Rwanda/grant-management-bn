export type InvitationEmailDelivery =
  | {
      status: "sent";
      provider: "resend";
      messageId: string;
    }
  | {
      status: "not_configured";
      provider: "resend";
      error: "RESEND_API_KEY is not configured";
    }
  | {
      status: "failed";
      provider: "resend";
      error: string;
    };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendWorkspaceInvitationEmail(input: {
  email: string;
  inviteToken: string;
  workspaceName: string;
  role: string;
  expiresAt: Date;
  appOrigin?: string;
}): Promise<InvitationEmailDelivery> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: "not_configured",
      provider: "resend",
      error: "RESEND_API_KEY is not configured",
    };
  }

  const from = process.env.RESEND_FROM?.trim() || "onboarding@resend.dev";
  const requestedOrigin = input.appOrigin?.trim();
  const allowedOrigin = requestedOrigin &&
    (requestedOrigin.startsWith("https://") || requestedOrigin.startsWith("http://localhost"))
      ? requestedOrigin
      : "";
  const appOrigin = (allowedOrigin || process.env.APP_ORIGIN?.trim() || "http://localhost:5174")
    .replace(/\/$/, "");
  const acceptUrl = `${appOrigin}/auth/register?inviteToken=${encodeURIComponent(input.inviteToken)}&email=${encodeURIComponent(input.email)}`;
  const roleLabel = input.role.replaceAll("_", " ");
  const expires = input.expiresAt.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const subject = `Invitation to join ${input.workspaceName}`;
  const text = `You have been invited to join ${input.workspaceName} as ${roleLabel}.\n\nAccept your invitation: ${acceptUrl}\n\nThis invitation expires on ${expires}.`;
  const html = `
    <div style="font-family:Arial,sans-serif;color:#16213A;max-width:600px;margin:auto">
      <h2>You're invited to ${escapeHtml(input.workspaceName)}</h2>
      <p>You have been invited to join <strong>${escapeHtml(input.workspaceName)}</strong> as <strong>${escapeHtml(roleLabel)}</strong>.</p>
      <p><a href="${escapeHtml(acceptUrl)}" style="display:inline-block;padding:12px 18px;background:#0E6466;color:#fff;text-decoration:none;border-radius:6px">Accept invitation</a></p>
      <p>This invitation expires on ${escapeHtml(expires)}.</p>
      <p style="color:#5A6275;font-size:12px">If the button does not work, copy this link:<br>${escapeHtml(acceptUrl)}</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `Grant Ledger <${from}>`,
        to: [input.email],
        subject,
        text,
        html,
      }),
    });

    const data = await response.json().catch(() => ({})) as {
      id?: string;
      message?: string;
      error?: string;
    };

    if (!response.ok) {
      return {
        status: "failed",
        provider: "resend",
        error: data.message || data.error || `Resend rejected the email (${response.status})`,
      };
    }

    return {
      status: "sent",
      provider: "resend",
      messageId: data.id || "unknown",
    };
  } catch (error) {
    return {
      status: "failed",
      provider: "resend",
      error: error instanceof Error ? error.message : "Resend delivery failed",
    };
  }
}
