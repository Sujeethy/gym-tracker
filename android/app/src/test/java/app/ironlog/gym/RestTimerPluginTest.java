package app.ironlog.gym;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class RestTimerPluginTest {
    @Test
    public void parseLongValue_handlesLongEpochMillis() {
        assertEquals(1797937450123L, RestTimerPlugin.parseLongValue(1797937450123L, 0L));
    }

    @Test
    public void parseLongValue_handlesIntegerAndDouble() {
        assertEquals(0L, RestTimerPlugin.parseLongValue(0, 99L));
        assertEquals(15L, RestTimerPlugin.parseLongValue(15, 0L));
        assertEquals(1797937450123L, RestTimerPlugin.parseLongValue(1797937450123.0, 0L));
    }

    @Test
    public void parseLongValue_handlesStringAndFallbacks() {
        assertEquals(1797937450123L, RestTimerPlugin.parseLongValue("1797937450123", 0L));
        assertEquals(15L, RestTimerPlugin.parseLongValue("bad", 15L));
        assertEquals(42L, RestTimerPlugin.parseLongValue(null, 42L));
    }
}
