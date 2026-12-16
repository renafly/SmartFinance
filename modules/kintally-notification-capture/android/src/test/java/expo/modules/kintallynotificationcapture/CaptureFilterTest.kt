package expo.modules.kintallynotificationcapture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class CaptureFilterTest {
  private val allowed = setOf("pt.bank")

  @Test
  fun capturesAllowlistedPackages() {
    assertEquals(Decision.CAPTURE, CaptureFilter.decide("pt.bank", allowed, ongoing = false, groupSummary = false))
  }

  @Test
  fun onlyRecordsThePackageNameOfOtherApps() {
    assertEquals(Decision.RECORD_PACKAGE_ONLY, CaptureFilter.decide("com.chat", allowed, ongoing = false, groupSummary = false))
  }

  @Test
  fun ignoresOngoingAndGroupSummaries() {
    assertEquals(Decision.IGNORE, CaptureFilter.decide("pt.bank", allowed, ongoing = true, groupSummary = false))
    assertEquals(Decision.IGNORE, CaptureFilter.decide("pt.bank", allowed, ongoing = false, groupSummary = true))
  }

  @Test
  fun dedupeKeyIsStableForARepostAndDistinctForANewNotification() {
    assertEquals(CaptureFilter.dedupeKey("k", 1L, "Compra", "5,07 €"), CaptureFilter.dedupeKey("k", 1L, "Compra", "5,07 €"))
    // Same notification id reused by the bank for a second, identical purchase: a new `when` keeps it.
    assertNotEquals(CaptureFilter.dedupeKey("k", 1L, "Compra", "5,07 €"), CaptureFilter.dedupeKey("k", 2L, "Compra", "5,07 €"))
    assertNotEquals(CaptureFilter.dedupeKey("k", 1L, "Compra", "5,07 €"), CaptureFilter.dedupeKey("k", 1L, "Compra", "6,00 €"))
  }

  @Test
  fun trimKeepsTheNewestEntries() {
    assertEquals((3..502).toList(), CaptureFilter.trimToLast((1..502).toList(), 500))
    assertEquals(listOf(1, 2), CaptureFilter.trimToLast(listOf(1, 2), 500))
  }
}
