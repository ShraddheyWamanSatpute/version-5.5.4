import { Suspense, lazy } from "react"
import { Box } from "@mui/material"
import HeroSection from "../components/HeroSection"

const RevolutionSection = lazy(() => import("../components/RevolutionSection"))
const InsightsSection = lazy(() => import("../components/InsightsSection"))
const StorySection = lazy(() => import("../components/StorySection"))
const ContactSection = lazy(() => import("../components/ContactSection"))
const Footer = lazy(() => import("../components/Footer"))

const SectionPlaceholder = ({ minHeight = 280 }: { minHeight?: number }) => (
  <Box
    sx={{
      minHeight,
      backgroundColor: "#F8F9FA",
    }}
  />
)

const HomePage = () => {
  return (
    <Box>
      <Box sx={{ pt: "80px" }}>
        <HeroSection />
        <Suspense fallback={<SectionPlaceholder minHeight={360} />}>
          <Box id="features">
            <RevolutionSection />
          </Box>
        </Suspense>
        <Suspense fallback={<SectionPlaceholder minHeight={300} />}>
          <Box id="dashboard">
            <InsightsSection />
          </Box>
        </Suspense>
        <Suspense fallback={<SectionPlaceholder minHeight={260} />}>
          <Box id="approach">
            <StorySection />
          </Box>
        </Suspense>
        <Suspense fallback={<SectionPlaceholder minHeight={420} />}>
          <Box id="contact">
            <ContactSection />
          </Box>
        </Suspense>
        <Suspense fallback={<SectionPlaceholder minHeight={220} />}>
          <Footer />
        </Suspense>
      </Box>
    </Box>
  )
}

export default HomePage
