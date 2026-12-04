import FormAnalyticsDropoff from './Dropoff'
import FormAnalyticsOverview from './Overview'
import FormAnalyticsReport from './Report'

export default function FormAnalytics() {
  return (
    <>
      <FormAnalyticsOverview />
      <FormAnalyticsDropoff />
      <FormAnalyticsReport />
    </>
  )
}
