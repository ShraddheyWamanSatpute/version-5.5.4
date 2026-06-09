import React, { useState } from "react"
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  Link,
  Paper,
  Step,
  StepContent,
  StepLabel,
  Stepper,
  Typography,
} from "@mui/material"
import {
  ExpandMore as ExpandMoreIcon,
  OpenInNew as ExternalLinkIcon,
  Key as KeyIcon,
  Help as HelpIcon,
} from "@mui/icons-material"

interface EmailSetupGuideProps {
  gmailConfigured: boolean
}

const EmailSetupGuide: React.FC<EmailSetupGuideProps> = ({
  gmailConfigured,
}) => {
  const [expandedSection, setExpandedSection] = useState<string | false>(false)

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2, p: 2, overflow: "auto" }}>
      {/* Gmail App Password Guide */}
      <Accordion
        expanded={expandedSection === "gmail-app-password"}
        onChange={(_, isExpanded) => setExpandedSection(isExpanded ? "gmail-app-password" : false)}
      >
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <KeyIcon color="primary" />
            <Box>
              <Typography fontWeight={700}>Setting Up Gmail App Password (SMTP)</Typography>
              <Typography variant="caption" color="text.secondary">
                Required for sending emails from the admin panel
              </Typography>
            </Box>
            {gmailConfigured && <Chip size="small" label="Configured" color="success" sx={{ ml: 1 }} />}
          </Box>
        </AccordionSummary>
        <AccordionDetails>
          <Alert severity="info" sx={{ mb: 2 }}>
            <strong>Important:</strong> App Passwords require 2-Step Verification to be enabled on your Google account.
            App Passwords are 16-character codes that give an app access to your Google Account without your main password.
          </Alert>

          <Stepper orientation="vertical" activeStep={-1}>
            <Step active>
              <StepLabel>
                <Typography fontWeight={600}>Enable 2-Step Verification</Typography>
              </StepLabel>
              <StepContent>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  2-Step Verification must be enabled before you can create App Passwords.
                </Typography>
                <ol style={{ margin: 0, paddingLeft: 20 }}>
                  <li><Typography variant="body2">Go to your Google Account at <Link href="https://myaccount.google.com" target="_blank" rel="noopener">myaccount.google.com</Link></Typography></li>
                  <li><Typography variant="body2">Click <strong>Security</strong> in the left navigation</Typography></li>
                  <li><Typography variant="body2">Under "How you sign in to Google", click <strong>2-Step Verification</strong></Typography></li>
                  <li><Typography variant="body2">Follow the on-screen steps to enable it</Typography></li>
                </ol>
                <Button
                  size="small"
                  variant="outlined"
                  endIcon={<ExternalLinkIcon />}
                  sx={{ mt: 1 }}
                  onClick={() => window.open("https://myaccount.google.com/security", "_blank")}
                >
                  Open Google Security Settings
                </Button>
              </StepContent>
            </Step>

            <Step active>
              <StepLabel>
                <Typography fontWeight={600}>Generate an App Password</Typography>
              </StepLabel>
              <StepContent>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Once 2-Step Verification is enabled, create an App Password:
                </Typography>
                <ol style={{ margin: 0, paddingLeft: 20 }}>
                  <li><Typography variant="body2">Go to <Link href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">myaccount.google.com/apppasswords</Link></Typography></li>
                  <li><Typography variant="body2">You may need to sign in again</Typography></li>
                  <li><Typography variant="body2">In the "App name" field, type <strong>1Stop Admin</strong> (or any descriptive name)</Typography></li>
                  <li><Typography variant="body2">Click <strong>Create</strong></Typography></li>
                  <li><Typography variant="body2">A 16-character password will appear. <strong>Copy it immediately</strong> — you won't see it again!</Typography></li>
                </ol>
                <Button
                  size="small"
                  variant="outlined"
                  endIcon={<ExternalLinkIcon />}
                  sx={{ mt: 1 }}
                  onClick={() => window.open("https://myaccount.google.com/apppasswords", "_blank")}
                >
                  Open App Passwords Page
                </Button>
              </StepContent>
            </Step>

            <Step active>
              <StepLabel>
                <Typography fontWeight={600}>Enter the App Password in Settings</Typography>
              </StepLabel>
              <StepContent>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Now paste the App Password into the admin email settings:
                </Typography>
                <ol style={{ margin: 0, paddingLeft: 20 }}>
                  <li><Typography variant="body2">Go to the <strong>Settings</strong> tab in this Email section</Typography></li>
                  <li><Typography variant="body2">Under "Gmail App Password (SMTP Sending)", click <strong>Edit</strong></Typography></li>
                  <li><Typography variant="body2">Enter your Gmail address</Typography></li>
                  <li><Typography variant="body2">Enter a Sender Name (e.g. "Your Name" or "1Stop Admin")</Typography></li>
                  <li><Typography variant="body2">Paste the 16-character App Password you copied</Typography></li>
                  <li><Typography variant="body2">Click <strong>Save</strong></Typography></li>
                </ol>
                <Alert severity="warning" sx={{ mt: 1 }}>
                  The App Password is stored securely and will not be displayed again. If you lose it, you'll need to generate a new one from Google.
                </Alert>
              </StepContent>
            </Step>

            <Step active>
              <StepLabel>
                <Typography fontWeight={600}>Test Your Setup</Typography>
              </StepLabel>
              <StepContent>
                <Typography variant="body2">
                  After saving, compose a test email from the <strong>Inbox</strong> tab to verify everything is working.
                  If sending fails, double-check:
                </Typography>
                <ul style={{ margin: "8px 0", paddingLeft: 20 }}>
                  <li><Typography variant="body2">The Gmail address is correct</Typography></li>
                  <li><Typography variant="body2">The App Password was copied correctly (no extra spaces)</Typography></li>
                  <li><Typography variant="body2">2-Step Verification is still enabled</Typography></li>
                  <li><Typography variant="body2">"Less secure app access" is NOT relevant — App Passwords bypass this</Typography></li>
                </ul>
              </StepContent>
            </Step>
          </Stepper>
        </AccordionDetails>
      </Accordion>

      {/* Troubleshooting */}
      <Accordion
        expanded={expandedSection === "troubleshooting"}
        onChange={(_, isExpanded) => setExpandedSection(isExpanded ? "troubleshooting" : false)}
      >
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <HelpIcon color="primary" />
            <Box>
              <Typography fontWeight={700}>Troubleshooting</Typography>
              <Typography variant="caption" color="text.secondary">
                Common issues and their solutions
              </Typography>
            </Box>
          </Box>
        </AccordionSummary>
        <AccordionDetails>
          <Box sx={{ display: "grid", gap: 2 }}>
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography fontWeight={700} sx={{ mb: 0.5 }}>
                "App Passwords" option is not visible
              </Typography>
              <Typography variant="body2" color="text.secondary">
                App Passwords only appear when 2-Step Verification is turned on. Go to{" "}
                <Link href="https://myaccount.google.com/security" target="_blank" rel="noopener">
                  Google Security Settings
                </Link>{" "}
                and enable 2-Step Verification first.
              </Typography>
            </Paper>

            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography fontWeight={700} sx={{ mb: 0.5 }}>
                Email sending fails with authentication error
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Double-check that the App Password was copied correctly (16 characters, no spaces).
                Also verify the Gmail address matches the account where the App Password was created.
                If problems persist, generate a new App Password and try again.
              </Typography>
            </Paper>

            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography fontWeight={700} sx={{ mb: 0.5 }}>
                Revoking an app password
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Remove the mailbox in the Settings tab, then delete the App Password from{" "}
                <Link href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">
                  App Passwords
                </Link>.
              </Typography>
            </Paper>
          </Box>
        </AccordionDetails>
      </Accordion>
    </Box>
  )
}

export default EmailSetupGuide
