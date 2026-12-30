package com.eventora.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.eventora.budget.BudgetDtos.ServiceDto;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Finding the service a customer's wish names, for "find vendors". */
class AiToolsTest {

    private static final List<String> CODES = List.of("venues", "caterers", "decorators", "photographers",
            "videographers", "dj-entertainers", "makeup-artists", "salons", "bakers", "event-planners",
            "invitations", "gifts", "transport", "sound-lighting", "furniture");

    private static Map<String, ServiceDto> catalog(List<String> codes) {
        Map<String, ServiceDto> catalog = new LinkedHashMap<>();
        codes.forEach(c -> catalog.put(c, new ServiceDto(c, c, "icon")));
        return catalog;
    }

    private static String serviceIn(String note) {
        return AiTools.serviceIn(note, catalog(CODES));
    }

    @Test
    void theServiceNamedFirstWins() {
        assertThat(serviceIn("We need a Photographer and a caterer")).isEqualTo("photographers");
        assertThat(serviceIn("Food first, then photos")).isEqualTo("caterers");
        assertThat(serviceIn("A chocolate cake for 40")).isEqualTo("bakers");
        assertThat(serviceIn("Wedding make-up and hair")).isEqualTo("makeup-artists");
        assertThat(serviceIn("Tent, chairs and tables")).isEqualTo("furniture");
    }

    @Test
    void aShortWordMustStandAlone() {
        assertThat(serviceIn("A DJ for the sangeet")).isEqualTo("dj-entertainers");
        assertThat(serviceIn("Two DJs, please")).isEqualTo("dj-entertainers");
        assertThat(serviceIn("Adjust the plan")).isNull();
        assertThat(serviceIn("A car for the groom")).isEqualTo("transport");
        // "card" is invitations, not "car".
        assertThat(serviceIn("Printed cards")).isEqualTo("invitations");
        assertThat(serviceIn("Scarf as a return favour")).isEqualTo("gifts");
    }

    @Test
    void hindiWordsAreFoundToo() {
        assertThat(serviceIn("मुझे फोटो वाला चाहिए")).isEqualTo("photographers");
        assertThat(serviceIn("केक और सजावट")).isEqualTo("bakers");
        assertThat(serviceIn("शादी के लिए डीजे")).isEqualTo("dj-entertainers");
    }

    @Test
    void onlyServicesOnEventoraCount() {
        Map<String, ServiceDto> noPhotographers = catalog(CODES.stream().filter(c -> !c.equals("photographers")).toList());
        assertThat(AiTools.serviceIn("A photographer and a cake", noPhotographers)).isEqualTo("bakers");
        assertThat(serviceIn("Somewhere nice and quiet")).isNull();
        assertThat(serviceIn("   ")).isNull();
        assertThat(serviceIn(null)).isNull();
    }
}
