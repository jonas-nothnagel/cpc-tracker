/*
 * How it works: the left-hand scenes, in the coherence brief's visual
 * language. One ink dot per target, then one per target pair, moving from
 * step to step the way the brief's dots settle. The page's own script calls
 * MethodScene.go(step) with the step's position in the walkthrough.
 *
 * Every number is one country's analysis as the brief shows it: Mongolia's
 * by default, or the example the page names on <html> (see EXAMPLES). Each
 * target dot carries its own target's flags, category and links (per-target
 * strings, in document order), so a dot moves where its target goes. Target
 * pairs are counted, not individually traced.
 */
(function () {
  "use strict";

  var INK = "#232e3d";
  var GREEN = "#2a7443";
  var GREEN_LIGHT = "#a8cbb2";
  var GREY = "#a9b3a4";
  var RED = "#d2432c";
  var RED_LIGHT = "#f1b1a4";
  var NONE = "#cfcfc9";
  var LINE = "#dfe2e6";
  var LINE_DARK = "#b9bfc7";
  var HUMAN = "#9a6b34";
  var BLUE = "#0468b1";
  var GREEN_MID = "#78ab86";

  // ── Words ──────────────────────────────────────────────────────────
  // The page's language picks the words; the data stay the same. Document,
  // area and theme names are the ones the brief shows in that language
  // (country config, category translations, the pipeline's theme
  // translations); target texts are the brief's own, a machine translation
  // where Mongolia has no original wording. Spanish renderings of
  // Mongolia's texts are machine translations made for this page.
  var LANG = (document.documentElement.getAttribute("lang") || "en").slice(0, 2);
  var LOCALE = LANG === "en" ? "en-US" : LANG;
  var WORDS = {
    en: {
      docs: ["Vision 2050", "Nationally Determined Contribution", "National targets for implementation of the Paris Agreement", "National biodiversity targets for 2030", "National Adaptation Plan", "Food Supply and Security Measures", "LDN Targets (Land Degradation Neutrality)", "Investing in Land Degradation Neutrality"],
      measure: ["A number and a date", "A number", "A date", "Neither"],
      globe: ["Sustainable use", "Biodiversity planning and finance", "Pollution management", "Green economy", "Biodiversity awareness and knowledge", "Restoration", "Protected areas and other conservation measures", "Biosafety", "Access and benefit sharing", "Not classified"],
      tones: ["aligned", "partially aligned", "potential misalignment", "no clear relationship"],
      themesAligned: ["Climate resilient agriculture and pasture management", "Climate and biodiversity enabling systems across sectors", "Sustainable land restoration and stewardship pathways", "Other aligned pairs"],
      themesApart: ["Land allocation pressures from agricultural expansion", "Water allocation pressures from irrigation growth", "Hydropower and livestock delivery in sensitive landscapes", "Other pairs with potential misalignment"],
      levels: ["strong alignment", "moderate alignment", "partial alignment", "no clear relationship", "potential misalignment"],
      // The worked example's two targets broken into their parts: Agent 1's
      // output for NBSAP 1 and NDC 4, word for word. Long fields are clipped;
      // the Action rows quote the clauses the comparison turns on, with every
      // omission marked.
      parts: [
        ["Goal", "Reduce biodiversity loss and maintain ecological integrity by 2030.", "Enhance the resilience of the water sector through the utilization of advanced technologies for conservation…"],
        ["Action", "Include all territory in spatial planning … maintain the proportion of natural ecosystems and prevent further decline …", "… create water accumulation facilities and ponds … deliver water through canals and pipelines to wildlife and livestock …"],
        ["Ecosystem", "All territory; natural ecosystems; land-use planning and soum territorial development planning.", "Water sector; river headwaters; groundwater systems and wells; glaciers, lakes, reservoirs, rivers, wetlands…"],
        ["Audience", "Authorities and planners responsible for spatial planning, land-use plans, soum territorial development…", "Local governments; the private sector; the mining industry; light and heavy industry; households; wildlife…"],
        ["Outcome", "Biodiversity loss is reduced, ecological integrity is maintained, the proportion of natural ecosystems is…", "Improved resilience of the water sector; enhanced conservation, restoration, and sustainable use of water…"],
      ],
      exA: { label: "1 Spatial planning", text: "By 2030, reduce biodiversity loss and maintain ecological integrity by including all territory in spatial planning and ensuring effective management.", date: ["By 2030"] },
      exB: { label: "Water resources 2", text: "Enhance the resilience of the water sector through the utilization of advanced technologies for conservation, restoration, sustainable use and secure water availability." },
      numDate: { label: "2 Land restoration", text: "By 2030, restore at least 30 percent of degraded ecosystems and improve ecological integrity and connectivity.", num: ["30 percent"], date: ["By 2030"] },
      num: { label: "3.11 Strategic wheat reserve: 100,000 tonnes", text: "Build strategic reserves of at least 100,000 tonnes of food and seed red wheat from each year's autumn harvest", num: ["at least 100,000 tonnes"] },
      captions: [
        ["Extraction · Mongolia", "Mongolia: 8 policy documents, read in full."],
        ["Extraction · Mongolia", "Page by page; forewords and annexes set aside."],
        ["Extraction · Mongolia", "178 targets from Mongolia's documents, word for word."],
        ["Extraction · Mongolia", "Every figure, year and framework traced to its source."],
        ["Human step", "A reviewer keeps, edits or adds targets."],
        ["Analysis · Mongolia", "48 of Mongolia's 178 targets carry a number or a date."],
        ["Analysis · Mongolia", "Each target placed in a category of the selected lens."],
        ["Analysis · Mongolia", "13,404 target pairs: every target against every target in the other documents."],
        ["Analysis · Agent 1", "Each target broken into 5 parts before any comparison."],
        ["Analysis · Agent 2", "Each pair rated from the two targets' texts."],
        ["Synthesis · Mongolia", "Across Mongolia's policies, 66% of target pairs are aligned; 5% show potential misalignment."],
        ["Synthesis · Mongolia", "Aligned and potentially misaligned pairs grouped into recurring themes."],
        ["Human step", "Each AI explanation can be rated with a thumb and a note."],
        ["Level 2 · Finance · Mongolia", "157 of Mongolia's 178 targets align with at least one of 28 reviewed budget programmes."],
        ["Level 3 · Implementation · Mongolia", "173 of Mongolia's 178 targets align with at least one of 39 reported measures."],
      ],
      targets: function (n) { return fmt(n) + " targets"; },
      nOf: function (a, b) { return fmt(a) + " of " + fmt(b); },
      found: "“2030” found in the source text",
      sourceCbd: "Source: the national target as recorded on the Online Reporting Tool of the Convention on Biological Diversity",
      budgetFoot: "28 reviewed budget programmes (Biodiversity Expenditure Review)",
      measuresFoot: "39 reported measures (Biennial Transparency Report)",
      sameDoc: "Same document: not compared",
      block: function (a, b, c) { return fmt(a) + " × " + fmt(b) + " = " + fmt(c) + " target pairs"; },
      eachDot: "Each dot is one target pair",
      oneTarget: function (n, doc, lbl) { return "The " + fmt(n) + " target pairs of one target: " + doc + ", " + lbl; },
      verdict: "Potential misalignment",
      why: "Competing for resources: land",
      other: "Other",
    },
    es: {
      docs: ["Visión 2050", "Contribución Determinada a Nivel Nacional", "Metas nacionales para el Acuerdo de París", "Metas nacionales de biodiversidad para 2030", "Plan Nacional de Adaptación", "Medidas de seguridad alimentaria", "Metas LDN (degradación de las tierras)", "Inversión en LDN"],
      measure: ["Una cifra y una fecha", "Una cifra", "Una fecha", "Ninguna"],
      globe: ["Uso sostenible", "Planificación y financiación de la biodiversidad", "Gestión de la contaminación", "Economía verde", "Concienciación y conocimiento sobre la biodiversidad", "Restauración", "Áreas protegidas y otras medidas de conservación", "Bioseguridad", "Acceso y participación en los beneficios", "Sin clasificar"],
      tones: ["alineados", "parcialmente alineados", "posible desalineación", "sin relación clara"],
      themesAligned: ["Agricultura resiliente al clima y gestión de pastizales", "Sistemas facilitadores para el clima y la biodiversidad en todos los sectores", "Vías para la restauración sostenible de la tierra y su gestión responsable", "Otros pares alineados"],
      themesApart: ["Presiones sobre la asignación de tierras derivadas de la expansión agrícola", "Presiones sobre la asignación de agua derivadas del crecimiento del riego", "Desarrollo de la energía hidroeléctrica y la ganadería en paisajes sensibles", "Otros pares con posible desalineación"],
      levels: ["alineación fuerte", "alineación moderada", "alineación parcial", "sin relación clara", "posible desalineación"],
      parts: [
        ["Objetivo", "Reducir la pérdida de biodiversidad y mantener la integridad ecológica para 2030.", "Mejorar la resiliencia del sector hídrico con tecnologías avanzadas para la conservación…"],
        ["Acción", "Incluir todo el territorio en la planificación espacial … mantener los ecosistemas naturales …", "… crear estanques y depósitos de agua … llevar agua por canales y tuberías al ganado …"],
        ["Ecosistema", "Todo el territorio; ecosistemas naturales; planificación territorial de los soums.", "Sector hídrico; cabeceras de ríos; aguas subterráneas y pozos; glaciares, lagos, ríos…"],
        ["Destinatarios", "Autoridades y planificadores de la planificación espacial y territorial…", "Gobiernos locales; sector privado; minería; industria; hogares; fauna silvestre…"],
        ["Resultado", "Se reduce la pérdida de biodiversidad y se mantiene la integridad ecológica…", "Mayor resiliencia del sector hídrico; mejor conservación y uso sostenible del agua…"],
      ],
      exA: { label: "1 Planificación espacial", text: "Para 2030, reducir la pérdida de biodiversidad y mantener la integridad ecológica incluyendo todo el territorio en la planificación espacial y garantizando una gestión eficaz.", date: ["Para 2030"] },
      exB: { label: "Recursos hídricos 2", text: "Mejorar la resiliencia del sector hídrico mediante el uso de tecnologías avanzadas para la conservación, la restauración, el uso sostenible y la disponibilidad segura de agua." },
      numDate: { label: "2 Restauración de tierras", text: "Para 2030, restaurar al menos el 30 por ciento de los ecosistemas degradados y mejorar la integridad y la conectividad ecológicas.", num: ["30 por ciento"], date: ["Para 2030"] },
      num: { label: "3.11 Reserva estratégica de trigo: 100.000 toneladas", text: "Constituir reservas estratégicas de al menos 100.000 toneladas de trigo rojo para alimento y semilla a partir de la cosecha de otoño de cada año", num: ["al menos 100.000 toneladas"] },
      captions: [
        ["Extracción · Mongolia", "Mongolia: 8 documentos de política, leídos en su totalidad."],
        ["Extracción · Mongolia", "Página por página; prólogos y anexos se dejan de lado."],
        ["Extracción · Mongolia", "178 metas de los documentos de Mongolia, palabra por palabra."],
        ["Extracción · Mongolia", "Cada cifra, año y marco, rastreado hasta su fuente."],
        ["Paso humano", "Quien revisa conserva, corrige o añade metas."],
        ["Análisis · Mongolia", "48 de las 178 metas de Mongolia incluyen una cifra o una fecha."],
        ["Análisis · Mongolia", "Cada meta, ubicada en una categoría de la lente elegida."],
        ["Análisis · Mongolia", "13.404 pares de metas: cada meta frente a cada meta de los demás documentos."],
        ["Análisis · Agente 1", "Cada meta, descompuesta en 5 partes antes de cualquier comparación."],
        ["Análisis · Agente 2", "Cada par, calificado a partir de los textos de las dos metas."],
        ["Síntesis · Mongolia", "En las políticas de Mongolia, el 66 % de los pares de metas están alineados; el 5 % muestra una posible desalineación."],
        ["Síntesis · Mongolia", "Pares alineados y posiblemente desalineados, agrupados en temas recurrentes."],
        ["Paso humano", "Cada explicación de la IA admite un pulgar y una nota."],
        ["Nivel 2 · Finanzas · Mongolia", "157 de 178 metas de Mongolia se alinean con alguno de los 28 programas presupuestarios revisados."],
        ["Nivel 3 · Implementación · Mongolia", "173 de 178 metas de Mongolia se alinean con alguna de las 39 medidas reportadas."],
      ],
      targets: function (n) { return fmt(n) + " metas"; },
      nOf: function (a, b) { return fmt(a) + " de " + fmt(b); },
      found: "“2030” encontrado en el texto fuente",
      sourceCbd: "Fuente: la meta nacional tal como figura en la Herramienta de Presentación de Informes en Línea del Convenio sobre la Diversidad Biológica",
      budgetFoot: "28 programas presupuestarios revisados (Revisión del Gasto en Biodiversidad)",
      measuresFoot: "39 medidas reportadas (Informe Bienal de Transparencia)",
      sameDoc: "Mismo documento: no se compara",
      block: function (a, b, c) { return fmt(a) + " × " + fmt(b) + " = " + fmt(c) + " pares de metas"; },
      eachDot: "Cada punto es un par de metas",
      oneTarget: function (n, doc, lbl) { return "Los " + fmt(n) + " pares de metas de una meta: " + doc + ", " + lbl; },
      verdict: "Posible desalineación",
      why: "Competencia por recursos: tierra",
      other: "Otros",
    },
    mn: {
      // Shorter forms where the brief's name runs past four lines in a
      // column (the config's plain names).
      docs: ["Алсын хараа 2050", "Үндэсний хэмжээнд тодорхойлсон хувь нэмэр", "Парисын хэлэлцээрийн үндэсний зорилтууд", "Биологийн төрөл зүйлийн 2030 оны зорилтууд", "Дасан зохицох үндэсний төлөвлөгөө", "Хүнсний хангамжийн арга хэмжээ", "Газрын доройтлын саармагжуулалтын зорилтууд", "Газрын доройтлын хөрөнгө оруулалт"],
      measure: ["Тоо ба огноо", "Зөвхөн тоо", "Зөвхөн огноо", "Аль нь ч биш"],
      globe: ["Тогтвортой ашиглалт", "Биологийн төрөл зүйлийн төлөвлөлт ба санхүүжилт", "Бохирдлын менежмент", "Ногоон эдийн засаг", "Биологийн төрөл зүйлийн талаарх мэдлэг, ойлголт", "Нөхөн сэргээлт", "Тусгай хамгаалалттай газар, бусад хамгаалал", "Биоаюулгүй байдал", "Хүртээмж ба үр өгөөжийн хуваарилалт", "Ангилагдаагүй"],
      tones: ["уялдаатай", "хэсэгчлэн уялдаатай", "болзошгүй үл нийцэл", "тодорхой холбоогүй"],
      themesAligned: ["Уур амьсгалд тэсвэртэй хөдөө аж ахуй болон бэлчээрийн менежмент", "Салбаруудын хэмжээнд уур амьсгал, биологийн олон янз байдлыг дэмжих тогтолцоонууд", "Тогтвортой газрын нөхөн сэргээлт ба хариуцлагатай менежментийн замналууд", "Бусад уялдаатай хосууд"],
      themesApart: ["Хөдөө аж ахуйн тэлэлтээс үүдэлтэй газрын хуваарилалтын дарамт", "Усалгааны өсөлтөөс үүдэлтэй ус хуваарилалтын дарамт", "Эмзэг ландшафт дахь усан цахилгаан эрчим хүч болон мал аж ахуйн хэрэгжилт", "Болзошгүй үл нийцэлтэй бусад хосууд"],
      levels: ["хүчтэй уялдаа", "дунд зэргийн уялдаа", "хэсэгчилсэн уялдаа", "тодорхой холбоогүй", "болзошгүй үл нийцэл"],
      parts: [
        ["Зорилго", "2030 он гэхэд биологийн олон янз байдлын алдагдлыг бууруулах…", "Дэвшилтэт технологиор усны салбарын тэсвэрлэх чадварыг бэхжүүлэх…"],
        ["Арга хэмжээ", "Бүх нутаг дэвсгэрийг орон зайн төлөвлөлтөд хамруулах … байгалийн экосистемийг хадгалах …", "… ус хуримтлуулах байгууламж, цөөрөм байгуулах … суваг, хоолойгоор ус хүргэх …"],
        ["Экосистем", "Бүх нутаг дэвсгэр; байгалийн экосистем; сумын нутаг дэвсгэрийн төлөвлөлт.", "Усны салбар; голын эх; гүний ус, худаг; мөсөн гол, нуур, гол, намгархаг газар…"],
        ["Хамрах бүлэг", "Орон зайн болон сумын нутаг дэвсгэрийн төлөвлөлтийг хариуцагчид…", "Орон нутгийн засаг захиргаа; хувийн хэвшил; уул уурхай; үйлдвэр; өрх…"],
        ["Үр дүн", "Биологийн олон янз байдлын алдагдал буурч, экологийн бүрэн бүтэн байдал хадгалагдана…", "Усны салбарын тэсвэрлэх чадвар сайжирч, усны тогтвортой ашиглалт нэмэгдэнэ…"],
      ],
      exA: { label: "1 Орон зайн төлөвлөлт", text: "2030 он гэхэд бүх нутаг дэвсгэрийг орон зайн төлөвлөлтөд хамруулж, үр дүнтэй менежментийг хангах замаар биологийн олон янз байдлын алдагдлыг бууруулж, экологийн бүрэн бүтэн байдлыг хадгална.", date: ["2030 он гэхэд"] },
      exB: { label: "Усны нөөц 2", text: "Усны салбарын тэсвэрлэх чадварыг хамгаалах, нөхөн сэргээх, тогтвортой ашиглах болон усны найдвартай хүртээмжийг хангах зорилгоор дэвшилтэт технологийг ашиглах замаар бэхжүүлэх." },
      numDate: { label: "2 Газрын нөхөн сэргээлт", text: "2030 он гэхэд доройтсон экосистемийн дор хаяж 30 хувийг сэргээн, экологийн бүрэн бүтэн байдал болон холбоос чанарыг сайжруулна.", num: ["дор хаяж 30 хувийг"], date: ["2030 он гэхэд"] },
      num: { label: "3.11", text: "Жил бүрийн намрын ургацаас стратегийн нөөц бүрдүүлэх зорилгоор 100.0 мянгаас доошгүй тонн хүнсний болон үрийн улаан буудайн нөөц бүрдүүлэх", num: ["100.0 мянгаас доошгүй тонн"] },
      captions: [
        ["Зорилт гаргах · Монгол Улс", "Монгол Улс: бодлогын 8 баримт бичгийг бүрэн уншина."],
        ["Зорилт гаргах · Монгол Улс", "Хуудас бүрийг уншиж, оршил болон хавсралтыг хасна."],
        ["Зорилт гаргах · Монгол Улс", "Монгол Улсын баримт бичгүүдээс 178 зорилтыг үг үсгээр нь гаргасан."],
        ["Зорилт гаргах · Монгол Улс", "Тоо, он, хүрээ бүрийг эх сурвалжтай нь тулгана."],
        ["Хүний оролцоо", "Хянагч зорилтуудыг хадгалж, засаж эсвэл нэмнэ."],
        ["Шинжилгээ · Монгол Улс", "Монгол Улсын 178 зорилтын 48 нь тоо эсвэл огноо агуулдаг."],
        ["Шинжилгээ · Монгол Улс", "Зорилт бүрийг сонгосон ангиллын хүрээний нэг ангилалд хуваарилна."],
        ["Шинжилгээ · Монгол Улс", "13,404 зорилтын хос: зорилт бүрийг бусад баримт бичгийн зорилт бүртэй харьцуулна."],
        ["Шинжилгээ · 1-р агент", "Харьцуулахаас өмнө зорилт бүрийг 5 хэсэгт задална."],
        ["Шинжилгээ · 2-р агент", "Хос бүрийг хоёр зорилтын текстэд үндэслэн үнэлнэ."],
        ["Нэгтгэл · Монгол Улс", "Монгол Улсын бодлогуудад зорилтын хосуудын 66% нь уялдаатай, 5% нь болзошгүй үл нийцэлтэй."],
        ["Нэгтгэл · Монгол Улс", "Уялдаатай болон болзошгүй үл нийцэлтэй хосуудыг давтагдах сэдвээр бүлэглэнэ."],
        ["Хүний оролцоо", "Хиймэл оюуны тайлбарыг эрхий хуруу, тэмдэглэлээр үнэлнэ."],
        ["2-р түвшин · Санхүү · Монгол Улс", "Монгол Улсын 178 зорилтын 157 нь хянасан 28 төсвийн хөтөлбөрийн дор хаяж нэгтэй уялдсан."],
        ["3-р түвшин · Хэрэгжилт · Монгол Улс", "Монгол Улсын 178 зорилтын 173 нь мэдээлсэн 39 арга хэмжээний дор хаяж нэгтэй уялдсан."],
      ],
      targets: function (n) { return fmt(n) + " зорилт"; },
      nOf: function (a, b) { return fmt(a) + " / " + fmt(b); },
      found: "«2030» эх текстэд олдсон",
      sourceCbd: "Эх сурвалж: Биологийн олон янз байдлын тухай конвенцийн цахим тайлагналын хэрэгсэлд бүртгэгдсэн үндэсний зорилт",
      budgetFoot: "Хянасан 28 төсвийн хөтөлбөр (Биологийн олон янз байдлын зарлагын тойм)",
      measuresFoot: "Мэдээлсэн 39 арга хэмжээ (Хоёр жил тутмын ил тод байдлын тайлан)",
      sameDoc: "Нэг баримт бичиг: харьцуулахгүй",
      block: function (a, b, c) { return fmt(a) + " × " + fmt(b) + " = " + fmt(c) + " зорилтын хос"; },
      eachDot: "Цэг бүр нэг зорилтын хос",
      oneTarget: function (n, doc, lbl) { return "Нэг зорилтын " + fmt(n) + " хос: " + doc + ", " + lbl; },
      verdict: "Болзошгүй үл нийцэл",
      why: "Нөөцийн төлөөх өрсөлдөөн: газар",
      other: "Бусад",
    },
  };
  // ── Examples ───────────────────────────────────────────────────────
  // One data set per example. The page names its example on <html>
  // (data-example="countryx"); without one it is Mongolia's, as on the
  // English, Spanish and Mongolian pages. A data set holds the example's
  // figures and, where it has its own, the words only it uses (`words`,
  // laid over WORDS in the page's language):
  //   docCounts   targets per document, in the brief's order (names: docs)
  //   perTarget   per target, in document order: its measurable group (0 a
  //               number and a date, 1 a number, 2 a date, 3 neither), its
  //               primary GLOBE group (index into globe), and whether it
  //               aligns with at least one reviewed budget programme (fin) or
  //               reported measure (imp), 1 or 0
  //   measure     targets per measurable group (names: measure)
  //   globe       targets per GLOBE group shown (names: globe)
  //   tones       target pairs aligned, partially aligned, with potential
  //               misalignment, with no clear relationship
  //   themesAligned, themesApart
  //               target pairs per recurring theme, as the brief counts them:
  //               a theme counts its tone's pairs between the documents it
  //               cites, so two aligned themes may count the same pair; a
  //               fourth entry counts the pairs outside every theme
  //   ratings     every target pair's rating, in the order of the comparison
  //               triangle: for each pair of documents (first before second),
  //               the first document's targets as rows and the second's as
  //               columns; h strong, m moderate, l partial, n no clear
  //               relationship, f potential misalignment
  //   exA, exB    the worked example's two targets: [document, place in it]
  //   measureEx   one real target per measurable group: [document, words key]
  //   budget, measures  reviewed budget programmes and reported measures
  var EXAMPLES = {
    // Mongolia's analysis as the brief showed it (gpt-5-4 run, 8 documents),
    // read 23 and 24 September 2026 from the dashboard payload.
    mongolia: {
      docCounts: [15, 36, 16, 20, 15, 41, 27, 8],
      perTarget: {
        measure: ["333333333013333", "000033333333333333333333333333333333", "0000000000013333", "20022222222222223322", "333333333333333", "03333333333333133113313113313333333333333", "033333313333333303333303333", "33333333"],
        globe: ["000000000602511", "202016601000513130000000000934411111", "2222223302201114", "15667220138113711441", "141500033000041", "19111240340439000000000000000000090939003", "050031013005010000201166011", "00615151"],
        fin: ["111111111111111", "111111111111111111111111111111111111", "1111111111111111", "11111111111111111111", "111111111111111", "10011111011011111011101101000100000000000", "111111111111111111111111111", "11111111"],
        imp: ["111111111111111", "111111111111111111111111111111111111", "1111111111111111", "11111111111111011111", "111111111111111", "11111111111110111111111111111011101111111", "111111111111111111111011111", "11111111"],
      },
      measure: [22, 10, 16, 130],
      globe: [75, 38, 15, 15, 10, 8, 8, 2, 1, 6],
      tones: [8862, 3861, 671, 10],
      themesAligned: [2636, 2527, 2115, 1584],
      themesApart: [295, 150, 71, 155],
      ratings: "mmhhhhhmmmmmmmmmmhhfhhmmlmmlmmmmhmmmmmmmmmmmhmmmmmmmmhhhhhhmmhhmmmmmmmhhmlmmmmmmmmmmmmhhmhmhhhhmmhmmhmlmmmhhmmmhmmmmmmmmmmmmlhhhhhmmmmmlmmmmmmhmmmmhmfmmmmmmmmmmmhhhhhhmmmmmmmmmmmmmmffmmffmmmmmmmmmmhhhhhmmmmmmmmmmmmmmmlmmlfffmfmlflmmmmmmmfhhhhhlmmlmlmmmffffffffffffffflffmflffmhhhlllflllmmmmmmmmmmmmmmmmmmmhhhhhhmmmhmmmmmhmmhmhhmhhhhmfhhhhhmmfmfmmmmfmmmmmmmmmmmhhhmhmhmmmhhhhmmmmmlmmmmmmmmmmlmmmhmmmhhhhhhhmhhhmhmmhmmhhhhmhhmmmmmmmmmmmmmhmmmmmmmhmmmmmmmmhhmmmmmmmmmmmmmmmmmhmhmmmhmmhmmmmmmmmmmmmmmmhmmmmhhmhhhhhhmhfhhmhmmmmmmmhmmmmmmmmmmmmhmmfllllllfllhmmmmmhmmmmmmhlmmhmmmmmllllllmllmhhmmmmllllllmllhmmmmmflllmllhmlhmmmmmhlmlmmlhllmmmmmlmllllllmlllmmlmlfllllflmlllmmllmmmmllllmlmmhmmmffmmlmfmfllmmmmmmmmmmmmmmmmmhhmmmmmmmmllflmhmmmmmmmmmmlmmmmmmmmmmmmmmmmmmmmmhmmmmmmmmmlmfmmmhmmmhhmmmmmhmlmhmmlmmmmmmmfmmmmhmmmhmmmmmmmmmmmmmmhhmmmmmmmmmmmmhhmmmmmhmlmhmmlmmmmmmfffmmmhmlmmmmlmmmmmfmfmmmmmmmmmmmlfmmmmfffflmlmflmmmlmflmmlfffflffffllflflfflllmmmmmmmhmlmhmmlmmmmmhhhhmhhfhmmhmmmhhhhmhhhmhmhmhmmhmmlmhhmmhhhmmhhhhmmhmmmmmhmmhhmmmhmhmmmhmmlmmmmmhmmmmmmmhhmhhhmhhhhmhhhhmhhhhmmhhmmhhhhmmmhhmmmmmhhmmmmmhmmmmmmmhhhhmmhhmmmmmhhhmmmmhmmmhmmmmmhhmmlmmmfmmmmmmhhmhmmmmfmmmmmmhhmmmmmmfmmfmmmlmhhllflffffffmflhfllmhmmmmmmmhhmmmmhmhhmfhmmfmfmmmhmmmmmhmmffmmmmhmhhmmhmmmmhhmmmmmhmmhmmmmmhmmhmmmmmmmlmmmmmmhmhhmmmmmmmmmmmflmmmmmhmmfmfffmmflffmmmmhfffmffflflmmlllmmmmmmhhmmmmhmmhhmmmfmmhmhhmmmhhmlmmmmmmmhlmmmmmmmmmmmmmmmmmmmmmmmhhmmmmmmlmmmmmmlmlmmmlmmmllmfmfmmmlmfmfmmhmffmmmlllmlllmlmlmmmmmhmmfmfmfmmhmmfmmmmhfffmmhmlmmmmmmmmlmmmmmmmmmmmmfmmmmmfmfmmhhhmmmmmmmmmmmmlhmmmmmhmmmmmmhhhhmmhhhmmmmmmlmmmmlmmmhmhmmlmmmmhmmmmlmmhmfmmhhmhfmflllllmmlmmmmmmlmmmmmmmhmmmmmmmmhmmmmmmmmhhmmmmhmlmmmmmmlflllllmmmlflflfmfflfflfmffffflmffllllllllmllmlllmllflflfmmfllflmhlfllfmlllllllllllmlmmmmmmmmmmfmfmhfmmfmmhmhmffmmmmlmlmlmllmllmmmmmmmfmmlfmhmmffmmhmmmffmmmmlmlmlmllmlmmmmmmmmmmmlmmmllmlmmmlmmmlmlmlllmmlmmmfmmmmmfmmmfmfmfmffmffmfmlmlffmmfflfllllmmmmmmlmmmlhhhhhhhfmmmmmmmmmmmmmmmmlmmmhmhmhhhhmhmhmmmmmmmmllmlmlmmmmmmmmmmmmmmmmmmmmmmlmlmlhhhhhhhmmmmmmmmmmmmmmllmmmlhhhhhhhmmmmmmmfmmmmmmmmmlmmmhmmmmmmmmmmmfmmmmfllllllllmflmfmlhmmmmmfmlmlfllllllllffffflfhmffmffffflmmmllmmmlhhmhmhhmmmmmmmmmmmhhhmmmmhmmmmfmmmfmmmmmhhmhmhhhhmhhhmmfmmmmmfhmmmmmhmmmhhhmmmmhmhhhmhhhmhhhhhmhmmmmhmmmmmmhhmmmmmmmhmhhmmmmmmmmmmmmmmhmmmmhmmmmmmmmmhmhhhmmmmmmmmmmmmmhmmmmmmhhhmhmhmmhhmmhmmmmmmmmmmmmmmmmmmmhmmmhmmfhmmmmmmmmmmmmlmfmmmmmffffllffmmmmmmmmmhhmhmmmmhmmmmhmhhhhhmhhhhmhhmhhmhhmmmmmhhhhhhmmhhhhhhhhhhhmhhmmmfmmmmmmlmmmmhmmhhhhhhhhhhhmhhmmhmhhmmmhmmmmhhmmmmmmmmfmmmmmhhmmffmmllflfllmmmmmmfmmllflfmlmmmmmmlmmmlfmmllmhmmmmmmmmmflmmmmhmmmflllllfllllmmmlmmlmmmlllllllmmmmmfmmmlfmlllmmmmmmlmllllllmlmmmmmmlllmmlmlmllhmmmmmmmmmmmmmmmhhhhmmmmmmmmlmmmhmmmmlmmmlmlllllmmmmmmllllllmllmmmmmmhllllllhllmmmlllmllllllmllmmmmmmmllllllhllmmmmmmmllllllfllmmmmmmmllllllmllmmmmmmmllllllmllmmmmmmmllllllmlllmmlmlmllllllmlllmmmmmmmlllllmlllmmmmmlmmmmlmlmmlhmmhmmmmmmmmmlllmhhmmmmmmmmmmmmlhhhhllllllllllllmmmmmmmmmmmmmmmlhhhmmmmmmmmmmlmmhhhmmlmmmmlmmmllhmhmhmhhhmmhmhmmhhhhmmhmmmmmmmmmhhhhmmmmmmmhmmmmmmlmmmmmhhhmmmhmmmmmmmlmmmmmmhhmmmhhmmmmmmlhmmmmhhhmmmhhmmmmmmlmmmmmhhhhhmhmhmmhmmmmmhmmhhhhhmhmhmmhmmmmhhhmhhhhhhhhhmhhmmmmhhhmmhmmmmhmhmmmmmlmmmmmmmmmmmmhhmmhmmmmmmmmffffmmfffmmfmmlffmmmhhhhhmhhmmmhmmmmmmmmhhhhhmhhhmmhmmlmhhmmmhmmmmhmmmhhmmmmmhmmhhhhhmhhhmmhhmmmhhmmmhmmmmhmmmmmmmlmmmmmmmmmmmhmmmlmmlmmmmmmmmmmmmhmmmlmlmlmmmmmhmmmmmmhmlmhmmlmmmmmmmmlmmlmmlmmmmmmmmmmffffmlmmmlmmlmlmmmmmmmmmmmmhmlmmmmlmmmmmhhmmmmmhmlmhmmlmmmmmmmmmmhmhmmmhmmmmmmmmmmmmmfmhmlmmmmmmmmmmffmfmfmmmlmmmmmmmmmmmmmmmmmhmlhmmmmmmmmmmmmmmhmhmmmhmmmhmmmmmmmmmmmmmmlhmmlmmmmmmmmmmmmmmmmmmmlmmmmmmmmmmmmmmmmhmhmmmhhhmlmmmlmmmmmmlmllmmmmmmmmmmmmmmmhmmmmmmhhmmmmmmmmmmmhmmmmmhhhmmlmllmmmmmmmmlmmmmhmmmmmmmmmmmhmhmmhhhmmmhmhmhhhhmhmmmhhhhhmmmmmlmmmmmmmmmmmmmmmhmmlmmmmmmmmhlmhmmmmmmmmmmmhmmmmmhmmmmmhmhhmmhmmmmmmmmhmhhmfhmmfmfmmmhmhhmfhmmffmmmmhhmhhhmmmmmmmmmhmmmhmhhmhmhmmmhmffhhmmmhmhmmmmmhmmmhmmmmmmmmhmhhmmhmmmmmmmmmmmmmmhmmfmmmmmhmhmmmhmmmmmmmmhhmmmmmhhmmmmhhhhmmmmmhhmmmmmhhhmmmmmhhmmmmmhmmmhmhmmmhhmmmmmmmmmmmmmhhmmlmmmfmmhmmmhhhmlmmhmmmmmmmhhmmmmhmmhmmmmmhhmmmmmmmhmmmmmmmhhmmmmmmmmmmmmfhhmlmmffmmmmmfmhmmmmhmmmmmmmlmhhmmmmmmmmmmmmmhhmmmhmmmmlhhlmllhmhhmmmmmhhmmmmhhhhmmmmmmmmmmmhmmmmmlllmmmlllmmhhmmmmmmmmmmmmhhhmmlmmmmhhmmmhhhmlllmmmmlmmmhhhmmmmmhmmmmmmmhhhmmmhhhhmhmhhmlmmllmmmmfmlllmmffffmmmlmlffmmmllllmllllmllllllllmllflflmllllllhlmllfmlllllllllllmllmllmmmmfllmfmmflfflmhlmlfflmflllllllllmlllllmmmmlmflfmmfllflmmlhmffmmmllllmllllmlllllmmlmfmllfmmllfflfmlmllfmmmlllllllllmllmllmmlmflflfmfflfflfmfffffmmfllllllfllmllmllmmmmfmflfmfflfflfmlmfffmmllllllllmlmlllmmmmmmmlllfmmlmmfmhmmmlfflmlllllmllllmlmmmmmmmmmmmmfmmmmmfmhmmmmmmmmmmlmmmmmmlmllmmmmmmmflflfmffmffmhmmfmffmmmmllmmlmllmllllllmllflflfmmlllfllmlmlllmlllllllllllmllllllmllllflfmmfllflmmlmlllmlllllllllllmlllllmllmllllfmmfllflmhlflllmllllllmllllmlmmmlmmmmfmflfmmlllllmmlmmllmmmlllllllllmmmmmlmmlmmmllmmmlmllmmmmmmmllmmlllmmllllmlmlmmmmmmmlmllllllllmmmlmllllmllllmmllllmlllmlmlllmllllmmlmllmmmmmlllllllllmmllllmmmmmmmmmmmmfmfmmfmmfmmmmhhffmhmmlmmmmmmmmmmhmmmhmmmmmmmmmhmmlmmmmhhhhmhhmmmmmmmmmmlmmmmmmmmmmmmfmmhmmfmmmmhhmmmhmmlmmmmlmlmlmmmmhmmmmmhmmmmmlmlmmmmhhhmmhhmlmmmmmmlmlmmmmmhmmlmfmfmmfmmfmfmmhhffmmfmllmllmllmmmmmmhhmmmmmmmhhmhhmmmhmmmmmmmmmlmmmmmmmmlmmmmmmmmmmmmmhhmmhmmmmhmfmlmmmmlmmmmmmlmlmmmmhmmmmmmmmhhmhmfmhhmfmllmmmmlmmmmmmlmmmmmmhhmmmmmmmhhmmmmmmmhmmmlmmmmlmmmmmmmmmmmmhhhmmmmmmmhhmhmhmhhmmmmmmmmmlmmmmmmmlmmlmmmmmmlllllllllllllllmllllmmlmlllllmmmmlmmlmmmmmmmmmmmlmmmmmmmmmlmmmmmmmlmmlmmmmllmlmmmhlmmmmmmlmllmmmlmmllmlmmmllmmlmhlllllllllllhlllllllllllllmlllllllllllllllmmmmmmmmmmmmmllmmlmllmmmmmmllmmlmmlllllmmmllmllmmmmlmmmmmmlmlllmmlhhmmmmmmmllmlllmlllllllllmllllllmlllllmmlmlllllllllllllllmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmhmmmmmmmmmmmmmmmmhmhmmmmmmmmmmmmmmmhmmmmmlmmmmmmmmmlmmmmmmmmmlhhhhmhmhmmllmllmlhlmmlmmlmlhhhmmmlhmhmmmmmmmmlmmmmmmmmmmmllmlmlhhhhmhmlmlmmlmmlmmhhhmmmmhmhmmmmmmmmmmmmhhmmlhmmmmmmmmmmmfmmmlmmmmmmhmmlhhmmlmhhmhmmmmmmfmmmmmhhmmmmmmmmmlmmmmmlmlmmmmmmmmmmmlmmmmmmlmlmmmmmhmmmmmmmmmmmlmmmmlmlmlmmmmmmmfmmmmmffmmlhhhhlhmhlmmmmlmmlmmmmmmhmmlhhhhlmmhmmlmmmlmlmmmmlmhlmmhhhhmhhhmmmmmmlmlhlmmlmmlmlhhhhlhmhlmmmmmmmlmlmmmmhmhhmmmmmmlmmmmmmmmmmmlmmlmmmmlmmmlmmlmmmmmmmmllmlmmmmmmmlmmmlmlllmllllllllmlmmlmmmmlmmlllllmlhhhhhhhmmmmmmmmmmlmmlmlllmlhhmmmhmmmlmmmmllllfllllllllmhmmmmmmmlmmlfflllmmlllllllhhhhhhhmmmmmlmllmmmmmllmlmlhhhhhhhmmmmmmmmmmmmmlllllmlmmmmmmmhhhhhhmlmmlmllllllllmfmmmmlhmfhhmmllllmmmmlmlmlmlmmmmmhhmmmmflfmlmmllllmllmllmmlmhhmhhmmllllmmlllllmlmmmmmmmhmhhhhmllmmmlmlmlllmlllllllllmlmlmllllmmmllllmmmmlmmmmmmlmmlmlmmlmmmmmmlmmmmlmmmmmmlmmlmmmmmmlllllllmmmllmlmlllllllmlllmmmmmmlmmmmmlmmmmmlmmmmmmmmmmmmmmlmmmmmmmmmmmmmmmmmmmlmmmlmmllmllllllmlmlllmllmmlmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmhmmmmhmmhmmhmmmmmhhhhhmmhhmhmmmmhhmhmmmmhhhhmhhmmmmmmmmmmmmmmmmmmfmfmmmlhmmmmhmlhmmhmhmmhmmmmmmlhhmhhmmmmmmmmmmmmmmmmmmlmmmmmmmmmmmmmmmmmmmmmmmfmfmmmmmmmmmmmmmhmmhhmhmmmmhhmhmlmmmmmmmlmfmmmmmlmlmmmmmlmmmmmmmlllmmmmlmmmmmmmmlmmmmmmmlmmllmmlmmmmmhmmmmmmmmmmlmmmmmmmmmmmmhmmmhmmhhmmfmfflmmmmmlmmmlmmmmmfffflmmmflmmmflfmmmlmmmmlmmmmllmmmlmmmmlmmmmlmmlmmlmmmlmmmmlmmmllmmlmmlmmmlmmmmlmmmmmhmmmmlmmhlmmmmlffffffflfllflllffmmlmlmllmmmmmlmmmlmmmmlffffllmmmlmmmmlmlmllmllllmmlmllmmmlmmmllmmlllhmmmmlmmhlmmmmlmmmmlmmmmllmlllmmmmlmmmmmmmmmmmhmmmmmhmmmmmmmmhmmmmmmmmmhmmmmmmmmmmmmmmmmmlmmmmhmmmmmmmmmmmhmmmmmhhmmmmmmmmmmmlmlmmmmffmmmmmfhmmllmmlllllmmllllmlmmmmllmmlllllmlmmmllllmmllllmmmmmmlllmlllllmlmlflmflllllllllmmllllmmmllllmlmmfflmfmmmhmmlmmllllllllllllllmmlllllllllllmlmmmmlmmmmmmmmllhhmmmmmhmmmmmhmhmmmmmmmmmmmmmmhhlmlmmmmllmmmhhhmmmmmhhmmmmhmmlllllmmllmllllmmlmllmmmlmmllllmmlmllmlllmlmmmmmmmmmmfmfmmflllllmmmhfflmhmlmmmmlmllllllllllmlllllllllllllllllllllllllllmlllllllllllllllllllmllllllllllllllllllmllllllmlllllllmflllllllmllllllllllllllmllllllllllllllmllllllllmllllllllmllllllmlllmmlllllllllllllmlllllllllllmllllllllllllllllllllllllllllmlllllllmllllmllllllllmllllllllmlmmlmmmmmmmmmlmmmlmlllmmhhhmmmmmlmmmmmmllllllllllllllllllllllllllllllllllllllmllllllllllmlllllllllllllllmlllllllllllmmllllllllllmlllllflflmfllfllmlmfffllllllllllllmmmmmmmmmmmlllmmmlmlmlmmlmmlllmmllmmmllmmmlllmlmmmmmmlmlmmlmmlmmmmmlmlmmmmlllmlllllmlllllllmllmlllmllllllllmmllllllmlllllllmllmmlmmlmllllmmmlmlllmmlmlllllllllllllllmmmlmllmmmllmmlllllllllllllfmlllllmlfmmmmmmmmlmlmlllllmllllllmlllllllllllllllllllmmllllllmllllllllllllllllllmlllmlllmllllllllllllllllllmmlllllmllllllllllllllmllllflllllllllllllllllllllflfllmmllmlllmlllllllllllllllllllllllllllfmmmmmmmmlmlmllllllllllllllllllllllllllllllllmlllmlnlmllllllllllllllllllmmlllllllmmmmmmmlmlmmllmlllmmmmmmlhmmmmmmmmmmmmmmmmmmmmmmmmmlmmmmmmmmmmmlmmlmmmmmmmllmmlmmmlllmmmlmllmmmmmmlmmmllmlmmmmlmmmmlmlmmmmmmmmmmlmmmmmlffmmmmllmlmmmmmlmmlmmmlllllmmmllmlmmmmmlffllmlllmllmmlllmfmmmmmlmllmmmlllllmmmlmmmmmmmmmmmmmhmmmmmmhhmmlmmmmmmmlmmmmmmmhmhhmfhmmmmfmmmhmhhmmhmmmmmmmmhmhhmfhmmfffmmmhmhmmmhmmmmmmmmmmhmmmmmmmmmmmlhmhmmmmmlmmmhhmhhhhmmhhhmmmmmmmmmhmmhmmhhhhmmhmhhmmhmmmmmmmmhmmmmmhmmllllmmmmmlllmmlmmmmllhhhhmmhmmmmmhhmmmhmmmmmmmmmmlmmhmmmmmmmmmmmmmmmmllllllllmmllhmhmmmmmmmmmmmmhmhmmmhmmmmmmmmhhhmmmmmmmmmmmmhhhmmmmmmmmmmmmhhhmmmmmmmmmmmmmlmmmmmmmmfmfmfmmffffmfmmmmffmmmmlfmmmmllmllmmmmmllflflfmmflfflfmlmfffmmflllllllllmllmllfmmmflfffffffffffmfffffmmfflllllfllmlmmlmmmmmflflfmmflfflfmlmlffmmmllllmllllmmmmllmmmmlllllmmllllllmlmllllmllllllllmlmmmmmhmhhmfmlmfmhlmffmmmmmmmfmmmmmmmmmmmmmmlmmmmmmmflflfmmlllfmmhmmlffmmmlllllmlllmmmmmmmhmmfmfmfhhfmffmmhmhmffmmmmmmmmmmmmmmmmmmmmmmfmlmfmmlmfflmmmmmllmmmmmlmmlmmmllllllllllllllllllllllmmlllflllllllllllllmmmmmmhmmmmmmmmhmlmmmmmmmhmhmlmmmlmlmmmmlmmhmmmmhmhmmmmfhhmmmmmmhmhmmmmmmmmmmmmmmmmmmmlmmmmmmmmmlmmlmmfmlmlmmmmmmmmlmmmmmmlmmmmmmmmmmlmmmlmmlmllmmmmmmllmlmmmmmmmlmhmmmmmmmmhmmmlmlmmllllllmmlllllmmlllmlllhlmmmmmmmmmmfmflfmmfmffmmmmmmffmmmmmmmmmmmmmllmmmmmmmlmlmfmmlllllmmlmmllmmmmllmmlmlmmlmmmmmmmmmmlmlhmlmmllmmlmmmlmmmllllmlmmmmmmmmmmmmmlmllmmmmllllmmlmmmlmmmmlllmlmmmmlmmmlmmmmlmmmlmmllllllmlmlllmlmllllllllmhhhmmmmhhhhmmhmmfmmmmmhhmmmhhhhmmlhmhhhmmmmfhmmmmhhhhmhhmmmmmhmhmmfmmmfmmmmmhhmmlmmmmmmmmmmmmmmmmfmmmmmmhmmmmmmmmmmmmmmmmmmmmmmmmmmmmmlmmmmmmlmmmmmmmmmmmhmmhhmmmlhhhmmmmhmmmmmmmmlhmmmmmmmmmhmmmmmmhlhhmhmhhmhhhhhmmmmmmmmmmmlmhmmmmmmmmmmmmmhmmhmmmmmhmlmhllllmlllmmmmlmmmmlmlllllhllmmlmmmmmmmlmmmmmllhmmmmmmhhhmmmhmmmmhmmhhhmmmmmmmmmlmmmmlmmmlmmmmmmmmmmmmmmlmllmmmmlllmmmmmmmmmmmmlllllllllllllllllllmlmmlllllmmmmmmlmmmmmmmmmmmmmmhmmmmmmmmmmmmmmmmmmmmmlmmmmmmhmhmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmlmmmmmmmmmmmmmmlmmmmmhhhhhmhhhhhhhmhhmhhhhhhmmhhmmmmmmmmmmmmmmmmmmmmmmhhmhmhmmhmhhmmmmhhmhmhmlmmmmmmmlmmmmmlmhhhhhmhhmmmmmmmmmmmmmmmmllllllllmhmmmmmmmhhmhhmmmhhmhhmmmmhmmmmhmmmmmmmmmmmmmmmmmmmmmmmmmmmmfmmmmmmmlmmmmmmmmmmmmmmmlmlmmmmmmmmmmmlmmmmmmmmmllmmmmllmmllmmfllllllmllflflfmmflfflfmlmlffmmllllllllllmllmmlmmmllmflfmmflmfmmhmhmfflmmlllllllllmlmlmmmmmmllllmmmlmmflmmmmlmlllmmllllllmlmlmllmmmmlmmmmmmmmmmfmhmmhmmfmmmmlmlmllllmlllllmlllflflfmmlmlfllhlmllfmlllllllllllmllmmlmmmlmllllmmlmllmmmmmlllllmllmmmllllmlllmmmlmmmlmlmmmlmlmmmmmmmmmlmmllmmmmlllmlmmmmmmmmlmmmmmmmlmflmmmhmmfmmmmllmlmlllmmmhmmmhmmmmmhmmmmmmfmmmmhhmmmhhmlmmmmmmmmmmmmmhmmmmmmmhhhhmhfmhhmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmhhmmmfmmmmmlllmmmmlmmmmmmmlmmllmmlmlllllllmllllllmllllllmllmlllllmmmlllmlmmlmmlmllmmlllmllmmmmllmmllmlmmlllmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmlmmlmmmmmmmmmmmmmmmmmmmmhmhmmmmmmhmmfmmmfmmmmmhhmmmmhmmmmlmlhmmmmmmmhmmhmmmmmlmmllmllmmmlllmllmmmmmmmmmmlmmlllllmlmmmmmmmmmmmmmfmmmlhhhhhhhhhmlmmmlmmhmmmlmmmmlmmmlmmlmmmmmmmlmmmlmmlmmmmlmmmlmmllmmmmlmmlmllmmlmmmllfflllllllhhhhhhhmmlmmlmfmmlmmlllllmlhhmhmhhmmmmmmmmmmlmmlmlmlmlmmmmmmmhhmhhmfffmlmmlllllmlmmmmmmmhhhhhmmllllmmmlmllmmllllllllmmlmmmlmmlmmmlmllmmmmllllmmmlmllmlmmlmhhmhhmmmmmmmmmmmhhhhmmmmhhhhmhhlmmmmmmmmmmmmmmmmhmhhhhmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmhmmmmmmmmmmmmllmlmmmllmmmmmmmmmlllllmlmmlmmmmmmmmmmmmlmlllnnllnlllllllllllmlmmlllllllllllllllllllmlmmmmmhlllllllllllllllmlmlmlmmmmmmmlllllllllllllmmlllmlmmllmmlllllllllllnlllllllllmmmlmhllllllllllllllmmmmlmmhmmmmmlllmlmllllmlllmmlmlmmmmhmmhmlmlllllllllllmmlmlmlmmmmmhmllllmllllllmllmlmlllmmmmmmlllllfllllllllllllfllmmlmmmffflllllllllllmmlmlmmmllllllllllfflllllflfmfmlmmmmlmmmfflllllllllnlllmlmlmlmlmmmmlllllfflllllflfffffffhmmmmmfffllmmlllmmllmmmmmmmhmmmmmmmlllmmlllllmlmmmmmmmhmmhhhmmmmlfllllllllfmmmfmlmmlmmmfflllllllllllllllllllmmmmmmllllllllllllllmllllllhmlmmmfflllfflllllflffflfllmfmffmfffflllllllllllllllllmmlmmmllllllmlllllmlfllllmlhmmmmmfllflhmmmmmmmmmmfmmmmmhmhhmmmlmmllllllllllllllllmmlmmmlllllmmlmlllmlhhhhhhhmmmmmlmmmmmlllllllllmmmmmmmmmlllllllllfflllllllfflmfffmllmllfflllfflllllflfffmfflllllllfffllmmlllllmlmllmllmmmmmmmlllmllllllllllmmmmmmmmlllmmllllllllllllllmmlmmmmmmlmmmlflmlllllllllllllllllmlllmmllllllnllllnllllllllllllllllllllllllllnlllllllllmllllllllllllllllllllllllllmlllmllllllllllllllllllllllmllllmlllllllllllnlllllllllmllllllllllllllllllllllllllmmmlmmlllllllllllllllllllllmlmllmlllllllllllllllllllllllmllmlllllmmmmmmmmllllllllllllllllllmmmmlmllmllmlllllllllllllmmmmmmlmmmlmmlllllllmlmlmlllmllflllllllmllmllllffllllllmmlllllfffflfflmmmmmmmmmmmmmmmllfllllllllllmlmflfmlmlmllfffllllllmlmlmlmfmmmmmmmmmmmmmllllmlllmmmmmmmhmlfmlllllffllmllflfflllllmmllmlllmmlmmllmlmmlmmmlllllmlllllllllllllllmllllllllllllllllllllllllllllllllllllllllllllllllllmhmmhmmhmhhmhmhhlhmmmmmmlhmmmmmmlllmmmmmlhmmmmmmlmmlllmllhmhhmmhlmlmmmmmhmhhhmhhhmmmmmmmmmmmmmhmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmllfmmmmmlmmmmmmhlmmmmlmmmmmmmmmmmmmhmmhmllmmmmmmmmmmmmmhmhhmmmmmlmmmmmmmlmmmmmmmlmmmmmml",
      // NBSAP Target 1 and NDC "Water resources 2".
      exA: [3, 0],
      exB: [1, 9],
      measureEx: [[3, "numDate"], [5, "num"], [3, "exA"], [1, "exB"]],
      budget: 28,
      measures: 39,
    },
    // BEGIN countryx: written by scripts/methodology-i18n/build_countryx.py from Country X's results; do not edit by hand.
    countryx: {
      docCounts: [106, 36, 29, 22, 16, 41],
      perTarget: {
        measure: ["3333333333333333333333333333333333333333333333333333333333333333333333333333303333333333333333333333333333", "333333333333333333333333333333333333", "13131311333013333333131011331", "2002222222222222222020", "3333333333333333", "03333333333333133113313113313333333333333"],
        globe: ["4160000000000000222020300004400645151161222121101211122222521122221132211622322232122233333231125151101122", "000000000000000000000005202102001002", "40000064012122031511021322222", "1464060742155308211211", "1141141111451111", "00010310150001000000000000000000012202002"],
        fin: ["1111111111111111111111111111111111111111111111111111111111111110111111111111111111111111111111111111111111", "111111111111111111111111111111111111", "11110111111111111111111111111", "1111111111111111111111", "1111111111111111", "00001000001000011001001101000100000000000"],
        imp: ["1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111001111110110", "111111111111111111111111111111111111", "11111111111111111111111111111", "1111111111111110111111", "1111111111111111", "11111111101010111111111111111111111111111"],
      },
      measure: [8, 18, 18, 206],
      globe: [93, 57, 54, 14, 12, 11, 7, 1, 1],
      tones: [12522, 10337, 273, 221],
      themesAligned: [7581, 5539, 2989],
      themesApart: [219, 48, 6],
      ratings: "hmmmlmlmmlmmmlmmmlmlmhmmmhmmhhmmmmmmhlllnlllllllllllllllmlllllllmmlhmllmhmllllllllllllllmlllmmlmmmmmhmlmmmmmmhhhmhmhhhhmhhhhhhhhhmhmmmlmmmmmmhmlmmhhmhmmmhhmhmhhmmhmmmmmlmllmmmlmmmllmmmmmmmmmhmmmhhmlmmmmmllmllmmllmmmlmhhhmhmmmmhmhmhhmmmmmmmmlmlmmmmlmhmmmmmmmmhmmmmmmmmmmlmmmmmllllmmmmllmmllmmmmmhmmmmmhmmmmlmmhmllllllmmmllmmllhhhhhmhhhhhhhhhhmhhhmmmmmlmmmmmmmmlmhhhhhmhhhhhhmhhhhhhhmhmmmmmmmmmmhmllhhhhhmmhhhhhmhhhmhhmmmmmmlmmmmlmmmllmmmmmhmmmmmhmmmhlmmhmlmllllmmhmmmlllmhmmmhmmmmmhmhhhlmmmmmmlmllmmmlmmmlmhhmmmmmmhhhhhhhhmhmhmmmmmmmmmmmmmmlfhhmhmmmmhhmhmhhhhhhmmhmmfmmmmmmmhfllmmmmmlmmmmmmhmmmmmmmmmllllllmmmlmllmmmmmlmmmmmmmlmmmmmmmhmhhmhhmhmmmmhmmmllmlllmlmmmlmmlmlmmhmmmmhhmhmlmmmmmmmmmmmmmmmmmmmmmmmfmhmhhhhhmhmmmmhmmmmmmmmmmmmmmmmmmmmmmhhmhhmmmmmmmmhmmmmmmllmmlmmmlmmmlmmmhmmhmmmmhmmmmmmmmlllllllllllllllllllmlmmmhhmhllmmmmmmmmmmmmmmmmmmmmmmmmmhhmmhhmmmmmmmhmmmmmmmmmmmmmmmhmmmmmhhhhhhmmmhmmmmhmllllllllllllllllllllllllllllmlllllllmmmmfmllmmmlmmmmmlmlmmmmmmlmhmllmmmmlmfmlmllllfllllmmllllmllmmmlmmllmmmmmmlmlmllmlmlmlmmmmmlmmmlmmmlhmllmmmmlmlmlmlmmlmlmlmmmlllmmmlmmlmhmllmmmmmmlmlmlmmlmlmlmmmlmlmmmlmmllhmllmmmmmmmmlmlmmmmmmlmmmmmfmmlmmmlmhhllmmmmlllllllllllllllllllllmlllmllhmllmmmmmmmmlmmmmmmlmmmmmlmlmmmmlmllmmllmmmmlmmmmmmmmmmlmmmmmlmmmmmmmmlmmmllmmmmmmmmlmmmmmmmmmmmmlmlmmmmmmmmhmmmmmmmhmmmlmmlmlmmmmmmmlmlmmmllmmmhmmmmmmmmmmmlmmlllmlmmmmmlmlmmmllmmlhmlmmmmmmmmmlmmlmlmlmlmmllllmmmmmmmmhmlmmmmmmmlllmllllmlllmmllllmmmlmmllmmllmmmmmmlllllmllmlllmlllllmmlmmllmmmlmmmmhlllllllllllllllllllllmlmmmhmmmllmmmlmmlllllmmlllllmmmlllmmmmmmhmmhllmmmmmmmmmmmmmmmmmmmmmmmmmmmmmhhmmhmmmhmmllllllllllmllllllllllmlmlmmmlhllmmlmlmlllllmlllmllmllllllmlmmmmhmmllmmmmmmmmmmmhhmmmmmhhmmmmmhmhhhhhmhmmhmhhlmmmmmhmmmmmmmhhhlmmhmmhmmmmmmhmmmmlmmmmmmmhhmmmmmhhmmmmhhmhhhmhmhhmmmhhlmlllllmmlmmllmlllllmmlhhmmhmhllmmlmlmmmmmmmhmmmmlhhmmmmmhmhhhhhmhmmmmhmmmmmmmmhmmmhmmhhmmmmmhmhhhhhmhmmhmhmlmmmllmhmmmmllhmmlmlhmmhhhmhmhmmmmmmlmlllllmmlmmllmmllllmmlhmmmhlhmlmlmmmmmmmmmmmmmmmlmmmmmmmmmmmmhmmhmmmmmmlmllllllllmlllmlllllmmmmmmmhmhmlmmmmlmllllllllllllmllllllmlmmhhmmhllmmmmlmmmmmmmmmmmmmmmmmmmlmmmmmmmmmmlmmmmmmlmlmmmmlmlmlmmmllmmmlmlmlmhhlmmmmmmlllllllllllllmllllllmlmmmmmmhllmmmhlmmmmmmmmmmmmmmmmmmmmmmmmmmhmhmmmmmmmmmmlmmmmmmmmmmmmmmmmmmmmmmhmhmmmmmmmmmmlmmmmmmmmmmmmlmmmmmmmmmhmhmmmmmmlmllllllllmllllllllllmlmmmmmlhllmlmllmlllnlllllllllllnlllmlmmmmhlhlnmllmlmmmlmmmmmmlmmmmmmmlmmlmmlmmmmllmmmmmmmmmmmmmmmmmmhmmmmmmmmhmmmmmhmmhmmhlmmllllmmlllmlmmmlllmmlmmllmmmllmmmmmllllllllllnlllllllllmlmmmmmlmllmlmllmlmlllmmmmlmmmmmlllmmmmmmmmlmllmmmmlllllllllllllllllllllmlmmmmmlmllmlmlmmmmmmmmmmmmmmhmhmmlhmmhmmmhmhmmmmmmlmmmlllmmlmlmlmmmlllmmlmmmmmmhmmmmmmmmmmlmmmllllmlmmmlllmmmmmmmmhmmmmmmmmmlmlllmmlmmmlmmmllllmlmmmmhmhmlmmmmlmllllllllllllmllllllmmmmmmmlmllmmmmlllllllllllllllllllllmlmmmmhlhllmlmllmmllllllmmlllmmmllllmlllmmmmmllmlmmmmlllllllllllllllmlllmllllmmmmlllllmlllllllllllnlllllllllmllllhmlmllmllmlllllnlllllnlllllnlllllllllmlllllllllllllllllllnllllllllllllllmllmlllllmmmmmlmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmlllllllllllllllllllllllllmlmllllmllmfllllllllllllllllllllmllmmmlllllmlmllmllllllllmllllllllmlmlmmmmmmmllmmmmmlllnlllnllllmlllllllllllllmlllnlllmlmlllmlllmmllmllllmllllllllllmllllllmllllllnnllnlllllllllmllmmmlllllllmllllllllllllnlllllllllllllllmlllllllllllllllllllllllllllllllllllmlmlllmlllllllllllllllllllllllmlllmmmlmllmlmlmllllllllllllmlllllllmllmmmmmmlmlllmlmmlllmmmlmmmlmmmlmlmmlhmmmhmhmlmmmmllllllllllllllmllllllllllllmlmllmllmllllllmlllmlmlmmllmlmmmmlmlmmmlmmmlmlmmmlmmmmlmmmlhmllmlmllmllllmmllmmlllmllllmmmlmlmlmmmlmlmmmmmmmmmmmmhmmmllllllllllmlllmmllmlllllllllmmlllmlmllllllllllllllmmlllllmlmlllmlmllmmlmlmllllllllmlllmmllllmmmmmmmhmhmlmmmmmmmhmhmmmhhmmmhhmhhmmmmllmllmmmllmmllmmmlmmmmmmlmmmmmlmlmllmllllllllmmllmlllllllmlllllmlmlllmmlmmmllmmlmmmmlmmmmlmmmmmmmmmmmmlmlmllllllmmmlmlmmlllllllllllllllllllllllllllllmmllmmlhhhmmlmmhmhhmmmmmmmmmlmmmmlmlmhhllnllllmmmlmllmlmmlmmllnlllhhlllmmllmmmmmllmmmmlmmmmllllmmhhhmmmmmlmmmmlmmmmmmmhmlmllllhhmmmmmmlmmmmlmlmmmlmmlllllllhhmmmmhllmllmlmlmmmlmmlllllmmhhmmmhhllmmmmlmmmmmlmmllmllllmmmmmmmllmllmmmlmmmllmmmmllllmmmmllmllmllmlllmlhllllllllllhhhmmlmmlmmmhlmlmmmlmmlllllllhhhmmmmmlmmmhmmmmmmmmmmmmllllhhhmmlmmlmmmmlmlmmmmmmlllllllmmlllllllmlmmlmlmmhlmllllllllhhmmmmmllmllmlmlmmhlmmlllllmmhhhmmmmmmmmmmmmlmmmmmmmmmmmllhhmfmmmmmmmmhlmmmmmmmmmmmllllmmhllllllmllmmmlmmlllmlllllmmmmlhmllhmhmhmmmmhhmhhmlmmlhmmmmlhhllmmhmmmmmmmmlmmmmmmmhmmmmmhhmmhmhhhmmhmmmmhhmmmmmhmmmmmhhmmmmhhmmmmmhhmhhmmmmmmmmmmlmmllmmmmhmlmmmmmmmlllllmmmlllmmllmmmmmmhhlmmlmmmlmmmmmmmmmhhmmmmhhmmlmmmmmmmlllllmmmmmmhhmlhmmhhmlmmmmmmhmllllmlllmlllmmlllllllllmlllllllllnmmmmmmhhhmmmmmmmmmmmmmmmmmmllmmlmlmmhhmmmmmmlmlmmlmmmllmllmmmmlmhhhmlmmmmmmmmmmmmhmmmmlmmmmlmmhhmlmmmmlmmmmmmmhmmmllmmmmlmmhhmmmmmmlmmmmmmmmmlmllmmmmmmhhhmlmmmmlmmmmmmmmmmmllmmlmlmmhhmmmmlllmmmmlllmlllllmmmmmmmhhmmmmmmlmmhmmmmmmlmllmmmmlmmhhmmmmmmlmmhhmmmmmmmllmmmmlmmmmmmhmmmlmmmmmmmlmlmlmmmmmlmmmmmmmmmmmmmmmmmmmmllllmmmmlmmmmmmmmmmmmmmmmmmllllmlhhmmlmhmmmmmmmmlmmmmmmhmmlmlmmmlmlmmmmmmmlmmlmlmmmlmmlllllmmlmlmmmhmmmlmmlmlmmmlmllllllmmlllmmllmmmmmlmmmmmlmmmlmmmmmmlmlmmlmhmhmhmhmmhhlhhmmmmhmmmmmmmmmmhmhmhmmmmhhmhhmmmmhmlmlllllllmmmmhmlmlmmlmmmmmmmmlllllllllmmhmhllmmhmlmmlllllmmhmmmmmmmhmhhhmmmhhhmhhmmmmmhllmmlmmllmlmmhmlmmmmhmmlllllmmmmmmmmmlhmhmhmlmmhmmmhmllmlmmmlllmmllhmhmhllmlmmlhhllllmmmmmmmmmllhmhmhmlmmmmmmhlllmlmmhmmmmmmmhmhmhmmmmmmmhhmmlmmhmmlmlmmllhmhmhmlmmmmmmhmllllmmmlllmlllmmmmhmlmmmmmmmlllllmmmmmmmmmlhhhhhmmmmmmmhmmmmmmmmmlmlmmllmmhmmmmmmhmlmmmmmmmhmmlllmmllhhhmmmmmmhmlhhmlmmmmmlmmmmmllmmhmmmlmlmmmhmllllmmhmmmlmmhhmmmmmmlhmmmmmmmllmllmmlllmmmmmhmmmmlmmmmmmmmllmllmmmmmmmmmmmhmhmmmmmmmmmmmmmmmmmmmmmmmmmmhmhmmhmmhmmmmlmmlmmmmmmmlmmmmmmmmmhmmhmmmmmmmmmlmlllllllmmmmmllmlmmlmmmlmlmmlllllllllmlmmhllmmmmlmmlllllhmlmmmmmmmmmmmmmmmhhmmmmmmmmmmmmmmmmmmmhmhmmhmhmhhmhhhmmmmmlmmmlllllhlhlmllhmhmlmhmllllmmmlllmmllmlmmmlmllmmnmmmllllmmmlmmmmmmmmhmmmlmlmmmhmmlmlmmlllllmlllmmmmmmlmhmmlhmlllmmmmmmmmmmmmmmmmmmmmmhmmmhmmmmmmmmmmlmmlmmmmmhmmhhhmmmmmllmmmhmmmlmmmmmmmmmmlmmmmmmmmmlmmmmmmmlmmlmmmmmhmlmmmmmmmmlllmhmmmllmmflmmhmmmlmlmmlhhmmllmmlllllmmllmlmmmmmmmhmlmmmlllmmmlmmmmmmmmmmmmhmmmmmlmmhhhhmmmmmllmmmmlmmllmmmmmhlmmhhmhmmlllllmlllmmmlmmmmmmhlmmhmmmhmllllllllllmmlllmmmmmlmlhmmmhlllllllllllmmllmmmmmhlmlhhmhhmmmmmmmmmmmmhmmmmmmhhmmmhmmmmmlllllllllmmmllmlllmmlhlhmmmhllmlllmmllmmmmmllllmmlmmmllmmllmmlmmmllmmmmmmmmmmmlhmmhmmmmmlllmlllllmllllhlmmmlllmlmlllllmmmllllllmllmhllmmlllmmmmllmmlllmmlllllmllmllmmnllmlmlllllllllllllmllllmllmmlmlllllmllllllllmllmmllmmmmmmlmmmmmmhmmmlllmmmlmmmllmmmlmmlmmhmhmllmmllmmmlllmmmllhmmmmlmlmlmmmmmmlmlmlllmmhmhllhmhmmmmlllmmmlllllllllmlmlmllhmhmllmmllllllmmmlmlmmmmhlmmmhmhmlmmmmmmmlmmmmlmmmmllmlmmlmmmmmllllllllmmmmlmmmmmmhlmmmmmhhlmmmmmmmmlllmlllmllmmlmmmmhmmmmmmmmmmlllmmlllmmllhlmmmmhhmlmmmmmmmmlmlllmmmlmmhmhmlmmhhlmhmmlmmhmmhhmmmmmllmllmlllmmmlmmlllllllmmmllllllmlmmlllhmmlmmlllllmmlllmmmmmmmlmllmlmmlmmllllllllmmmlmmmllmllmmmmmmmllmlllllmmlllmlllmhmlllmmmmmlllmllmmlhhhhmhhhhmmhmhhmhhhmmmhhhmmmmmmlmmmmmlmmmlmmhhhhmmhhhmmhmhmmmmhmmmmmmhhmmmmmmmmhmmmhmmmmmmmmhmmmmlmmmmmlmmmlmmmmmmhmmmmlmmmmmlmmmmmmmmmhhmmmmmmmmmmmmmmmmmmmmmmmllmlmmmmllmmmmllmllmmlllllmmllllmmllllmmlmhmllmlmmmmmmmmmlmmmmmmhmmmmlmmmmmmmmmmmmmllmhmlmmlmmmmllmmmlmmlllmmmllmllmllllmlllllmmlmhmmmmlmmmmllmmmllmmmmmhmlmmlmmmmmlmmmmlmmmmmhmllmlmmmmllmmmmmmmmmmmmmlllmmlmmlmmlhllmmmmmllmmmmmmmllmlmmmmmmmmmlllmmmmmmllmlmmmmmmmmmmmmmmmmmmmlmmmmmmmmmmmmlmmmmmmmmlmmmmmmmlmmmlllmmmmmmllllllmmmmmmlllmmhmmmhllmmmmmmmmmhmmmmmmmmmmmmmmmmmmmmmmmllmmmmmmmllmlmlllmmlmmlmlmlmmmmmlmmllllhhhhhhhmhmhhmmhmhhhmmmmhhhmmmmhmmmmmmmmmmmmmhhhhmhmhhmhmmhmmmhmmmmhhhhhhhhhmhhmmmmmhmmmmhhhhhhhmhmhmmmhmmmmmmmhhhhhhmhhmhhmmhmhhhmmmmhhhmmmmmmmmmmmlmmmlmmhhhmmmmmmmmhhmmmmmmmmmhmhmmmmmmmhhmmmmmmmmmmhhhmmmmmhmhhhmmmmmhmmmhhhhhhhhhhhhhhhhhhhmmhhmmmmmmmhmhhhmmmhhhmmmhmhmmmmmhmmmmmmmmmmlmmhmhhmmmmmmhmmmmmmhhmmmmmhmmmmmmmmmmmhmmmmmmmmmmmlmlmmhmmmmllmmmmmmmmmmmmllmhhmmmllmmmmmmhmmhmmmmhhhmmmmlmmmmmmlllmllllmmmllllllllllllllmllllmlmlllllllllllmmmhmmmmhmmmmmmmmmmmmmmmlmmmmlmlmmmmllmlllllmmmmmmlmmmmmmmllmlmlmmmmmmllllmmmlllllllllmmmmmmmlllmmlmmlllllllmmmmmhmmmmhmmmmmmlmlmmmmmmmmmllmmmmmmlllllllmmllmmllllmmmmllllllllmmmmmmmmllmmmmmmllmlmlmlmlmmmlmlmmmmmmllmlmmmmmmlmllllmmmmmlllmlmlllmlmmmlllmlmmlmllllllllhhhhmmmmhmmhmmhhmmmlhmmmmmmmmmmmmmmmmlmmmmmmmmmmmlllmmmmllmllmlmmmmlmmmmllmmmmmlmllmllmmmmmmmmmlmmmmmlmmmmmmmmlllmllllmmmlllllllllmllllmlnnlllllllllllllllmmlmmmlmmmmmmmmmmmmmmmhmmmmmmmmmhmmmmmmmmmmmmlmmmlllmmmmmlllllllhhlllmllllmmmmmmllmlllllmmlmmlllmmmlllllmllllllllmllllmmmlllllllllllmmmmmmmmmmmhhmlmmmmmmmmlmmmlllmmmmmmmmmmlmmmhhhhmmmmhmmmmmmmmmmmmmmmmhmlmlmmmmmmlmmlllmmfllmllllmmmlmllllllllllllmllllmmllmmlllllllmmmmmmmmlmmmmmmmlmmmmlmlmmmlmllmlmmlmllmmmmllmmmmllllmhmmmmllmmmmmmlllmllllmmmllmllmmlmlllllmllllmmmmlmllmmlmllmmmmmmllmmmmmmmmmmhmmmmmlmllllmmmmlmllmmlmllffflllmfmmmmlmllmlllllmllmllllmmmmllllllmllllllmlllllmmllmllmllhllmmlmmlllmmmmlmllmmmhlllmmmllllmmmllhllmllmlllllllllllmlllmllmlllllmmmmmmllmmmmmmllmmmmllmmlmllllmmmmmmllhmmmlmmmmmmmmmmmmmmhllmmmhmlmlmmllllmmmmmlmlllmlmmllmlllllllmmlllmllllmhmmmmmlllmlmmmllmlmmmhhmmmmmmmmmlmhmlmhmmmlhmmmmmmllmmmmmmlmmmmmmmmllmmmlllmmmmmlmmmmmmmmllmmllllmmmmmllllmlmmmmlmmllmlmmmmmlmlmlllmmmmmmhmlmmlmmmhllmmmmlmllllmllllllmmlllllllllmmhmmmmmmlmmmmmlmmmlmmmmmmmmmmmmmmmmmlmmmhmmmmmmllmmmmmmmmmlmmmmmmmmhmmmmmmmmmmmmmllllllllllllllllmmmmmmmmmlmmmlmmmhhmhhmhhmhmmhmmmmmmmmmmmmmmmmmmmmhmmmmmmmmmmmmmmmhmmmmmmmmmmmmmmmmmmmmmmmmmmmmmlmmlmmmmmlmllmlmlmmmmmmmmmmmmmmmlmhmmmmmmmmmmmmmlmmmmmmmmmmmmmmmlmmlmmllmmlllmlmlmmmmmmmmmmmlmmmmmmmmmmmmmmmmmmmmmmmmfmmmmmmmmmmlmmllmlmmmlllmlllmmmmhmmmmmmmhmmlmmmmhmmmmmllhmmmmmmmhmmmmmlmhmmlmmmmmmmmlmlmmmmllmmmmllmmmllmlllmmmmmlmmmllmmmllmmmmhmmmmmlmmmmlmmmmmmmmlmmmmlmlmmllllmllmllllmmmhmmmmmmmmmmmmmmmhmmmmmmmmmmmmmmhhmmmmmmmhmmmmmmmhmmmmmmmmmmmmmmmhmmmmmmmmmmmmmmmhmhmmmmmhmmmmmlmmmmmmmmmmmmmmmmmmmmmmhmmmhmmmmmmmmmmmmhmmmmmmmmmmmmmmmmmmmmmmmhmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmlmmmmmmmmmmmmmmmmmmmlmmmmmmmmmmmlmmmlmmmmmmmmlmmlmlmlmmmmmmmmlmmlmmmmhmhhmmmmmmmmmmmllllmmlllllllmlllllmmmlllllllmllmmmmhhmmmmmmmmmmlmmmmmmmmmmmmmlllmmhmmmmmmmmmmmmlmmlmmlmlllllmlllmmmmhlmlmmllmlllmmmhhmmmmmmmmmmlmmmmhmmmmlmlmlllllmmmlllmllmmlllmmmmmmmmllllmlmlmlmmmllmlmllmmllllmmmmlmllllmlllmmlmmmllllllmlllmmmmmmmmmmmmmmmlmmmmmmmmmmmlmmmlmmmmhlmmmlmlmmlllmmmhlmlmmllmmllmmmmmlmmmllmmmlllllmmlllllllmllllllmmlllllllllllmmmmmmmmmmmmmmmmmmmhmmmmmmmmmmmlmmmmmllmhlllmmlllllmllllllllllllmmmmmllmlmllmllllllmmlllllllllllmmmmmmmmmmmmmmmlmmmmmmmmmmhlmmlmmmhhhmmmmmmmmmmllllmmlmlmlmlmlllllmmmlllllllmmlllllmmlmlmlmlmlllmmlmmlmmlmllmmmllmmmmllmlmllllmllllllllllllllmmllllllllllllllllllllllllllllllllmmmmmmmmmmmmmmmmlllllllllllllllllllllmlllllllllllllmmmlllllllllmllllllllllllllllllmllllmmlllmllmllllllllllllllllllllllllllllllllllmllllllllllllllmmlmmlmmlllllmmlmmllllmmllmlmmllllmhmlmmmmlmmllllllllllmhllmlmlllmmmmlmmhmmllmmlmmmmmlmmmmmmmlmlmmmmmmmmmmmmlmmllllmllmlmlhmlllllllmllmmllhmllllllmmmllmllllmmllmmmmmmmmmmmmmmmllllllllllllllllmmmmmmmmmlmlllmmlmmlmmlmmlmmlmlmllmlmllmmllmmllmllllllllllllllflllllflfmlllllmllllllllllllnllllnllllnlllnlnnlnnlnnllnlnnlnnnllnnlllnlllllllllllllllllllnlllllllllllnlllllllmlmmmmmhmmmmmmmhhmmmmmmhmmmllmmmmlmlmmmmlmlmmlmmhmmmlmlmmhllmmlmmlllllllmmlllllmmllllllllmmmllmllmmllmllmhlllllmllllllllmllmlmlmllmmmmlmlmmhllmllmhmmmllmlmmlllllmllmllmlmlmmmmlmlmmmmlmmlmmlhmmmlmmmlllllmmlmlmmlmmmmmmlhlmmmhlmllmmlhhhhlmhmlllmllllmlmmmmmmmmmmmmmhhmmmhmmmmmmllllmmlmlmmmmlmlmmmmmhmmmmmmmhhmmmhmhhmmlllmmmmlmlmmmmmmlmmmmmmmmmmmmmhhmmmmmhhmmmllmlmmlmmmmmmlmlmmlmmhlmmlmlllmmlllllllhmhmlmmlllllllllmlmllllmmmmlmlmmhhlmllmmlhmhmlmmmlllmllllmmmmhmhhmmhmmmmmmmhmmhmmhmhmmmmhhmhhhhmmmmlmmmlmmmmmlmlmmhmmmmmhmmmmmllmmmlmlmlmllmmmmmmmhmmmmlmmmmlmlmhllmmmmllmmmmmhhmmmhllllmllmllllllllllllllmmlmlllllllllllllllllllllllllmlllllllllllmllmllllmlllllllllllmmlmllmllmlllllmlllllmmlmllfllllmlllllllllllmllmllmlllmmllllllhmlmmllllllllllllllllmlllllllllllllllllllmlllllllllllllllllllmmllmlmmllllllllllllllllllllllllllllllmllllllllmllllllfmmlllllmmlmlllllllllllllllllllllllllmlllmmmlmlmlmmlmllllllllllllllllnllllllmllllllllllllnlmlllllllllnllllllllllmlllmllflflfmmfllfllhlmlffmlfflllllllllnllllllllflflfllfllflfhlmllfmllfllllllllllllllllllllflflllllflfhlmllfmlllllllllllllllllllllflflflmfllfllhlmflfmlllllllllllllllllllllllllflmlllfllmlmllfmllllllllllllllllllmllflflflmlllfllmlmllfmllflllllllllnllllnllllllllllllllllmlllllmllllllllllllllllllmmmllllllmllllllmlmlllmllllllllllllllllllmmmlllllmmfllfllmlmllfmlmlllllllllllmmmllmlllllllmmllllllmlmllllllllllllllllllllllmllflflfmmfllllfmlmllfmllllllllllllllmlllmllfllllmmllllllmlmllllllllllllllllllllllllllllllllllllllllmllllllllllllllllllllllllllllllllllllllllmlllllllnllllllllllllllllllllllllllllnlllllllmllllllllllllllllllllllllllllllllllmllllllllllllllllllllllllllllllllllllllllmlllllllllllllllllllllmllmllmlmlmmmlmllmmmlmlmllllllllllllllllnlllllllllnlllllllnlllllllnlllllllllnllllllllllllllllllnllnnllllllnllllllllnnllllllmllmlmmlmlmmmlmlmmmmlmmmllmllllmmllllmlmmmmlmmmmlmlllmmllllmllhmmmlhmllllllllllllmmllmllmlmllmmlllmlmlmmlmllmlmllmmlllllllllllllllllllllnlllllllllllllllllllllllllllmllmlllllllmllllmllllmlllllllllllllllllllmllmllmllllmmlllllmmmmllllmllmllmlllllllllllllllllnllllllllmlllllllllllllllnlllmllmllllllllllllnlllllllllllllllmlllllllllllllllllmlmlllllmllmmmllmmlmlmmlmmmmllllmmlllllllllllllllllllllllllllmlllllllllllllllllllllllllllllllmlllllllnllllllllllnllllmllmllmlmlmmllllmmmmmmmllmmmmlmmmlllllllllllllllmlllllllllllmlmllllllllllllllllnlllllllllllllllllnlnllllllllllllllllllllmllmlllllllmlllllllllmlmmllllmllmllllllllmllmllllllllllllllllllmmmlllllllmllllllllmllmllllmmllllllllllllllmlllllllmllllllllllnlllllllnllllllllnllllllllllllllnlnlllnmlnlllllllllnnnnnlnlnlllllnnnlnlllllnllllllllllmlmlmlllmmllllllmlmlllllmlmllllllmmlmmmlmmllmlmlmmmlmmmmmmmmmlllmmmllmmmllllllllllllllllllllllllllllmllllllllllllllllllllllllllllnlnlnlllnllnllllnllllllllllnllllllllllmlmlllllmllmllllmlllllllmhllllllmlnlnlllmlllnlllnlnnllllllnnnlllhlnlnnlllllllmmllllllllmllllllmllmllllmlllllllllmlmlllllllllllllllllllllllllllllllmllllllllllllllllllllllmmllllllmlmllllllllllllllllmlllmlllllllllllllllllllmllllmllmllllllmlnllllnllllllllllnlllllllllllllllllmllllnlllllllllllllllllnlllnlllllllnllllllllnllllllllllllmlllllllmlllllllllllllmllllllllllllllnlllfnlllllllllllllllllllllnlllllllllllllnllllllllnlnllnnlllnlllnnllllmllllllnllllnllllllllllllllllllllllllllllmlllllllllllnllllllllllllllllllllllllllllmllllnllllllllllmlllllllllllmmlmllllllllllllllllllllllllllllllllllllllllllllllllllhlllllllllllnllllllllllllllllllllllnlllllmlllllllllllnlllmnllllllmlllllllllllllllllllllllllllllmlllllllllllllllllllllllllmllmlllmllmllllmllllllllmlmmlllmllmmmllmllllmmllmlnllnllmmllllllllllmlnlnnlllllllmnmllmllnllllnlnllllnllnllnllnlllnlnlnnlllnlllnnlllllllllmmllllllllllfllllllllflllllllllllllllllllmmllllllllllmlllllnllllllmlmlmmllllllllmlmmlllllllllllllllllllllllllllmllmmlllllllllllllllllllllllllmllllmlllllllllllllllllllllllllllllllnlllllllllllllnlllllllllllllllllllllllllllllllllllllllllllllllllllllllllhlllmlllllllllmlllllllllnlllllllllmllmlllllllllllllllllmllllllllllllllllllllllmlmlmllllmlllllllllllllllllllllllmlllllllllmllllnllllllnlllllllllllmllllllmlmllllllllllllnllllllllllmllllmllllllllllmlmlmmmmmmmlmlmmhmmmmlmmmmmlmllmmlllllmlllllmlllmlllllllmmllllllllmlmlllmlnllllllllnllllnllllnlnlllllllnllnllllllnlnlnlnllnmmmmmmmmmmmmlllmmfmllmlmmmllfllmmmmlmlmmhlnllllnllllllllllllllnllnllllllllnlllllllhhfflhmmmmmmmmllmlmmlmmmllmllmmhhhmmmmmlmmmmmmmmmmmmmmmmlmmmhhmmmlmmlmmmmlmmmmmlmmllmllllhhmmmmmllmmmmlmmmmmlmmlllllllhhmmfflllmmmmlllmmmmmlllmlmlmhhhmmmmmlmmmmmmlmmmlmmllmlmllmmlmlllllmlmmlmmmmhlmllllllllmhmmlmlmlmmmmlmlmmmlmllllllmmhhmmmmmmlhmhmlmmmmmmhmllmlmllhhhmmmlmlmlmhlmlmmmlmmlmmllmmhhhmmmmmmmmmhmmmmmmmmmmmmlmlmhhmmmmmmlmmhmlmlmmmmmllmllmllhhhmmmmmlhmmhlmlmmhmmmmmmlmllmmhmlmlllmllmmllmmmllmlllllmmhhhmmmmmlhmhhlmmhmmmhmllmlmmmhhhmmmmmlhmhmlmmmmmmmmmmmlmmmhhmmmmmmmhmmmlmmmmmmhmmlmlmllhhmhmllmlmmmmlmlmmlmmmlllllllhhhmmmmmlmmmhlmmmmmmmmmlmllllhhmffmlllmmmmlllmmmmmllllllmmmmmmmlmmlmmmmlmmmmmmmmlllllmmmmmhhmmmmmhhmmmmmmmmmmmlmmmlmhhmhmmlmlmhmmlllmmmmmmlmmlmmmmmmmmllmmhmhmlmmmmmmhlllllmmmmmlmmmlmmmhhllllmmlmhlllllmmmmmlhhmmhmhhhmmmlmmmmhmmllmmmmlmlhmmlmmhhhlmmlmmlmmmlllmmmmlmlmmllmmhmhmmmmmmlmmmmmmmhhhmmmmmmmmmmmmmmmmmmhmmmmlmllhmmmmmmmmmmhmhmmhmhmhmhmmmmmmllmmlmmllmlmmmllllmmmlmllllnmmmlmlmmllmmmmmmlmlmmllmmlllllmmmmlmmllmmhmmmlmmhmmmmmllllmmmmmmmlmlmmmlmmlmmmmmlmmlllllmmfmmhhmmmmhhmmmmlmmmmhmmmmlmmmlllllllmhmlmllmmmmllmmlllllhhhhhhhhhmmmmhhlmhmmmmmmmmhmmmmmmmmmmlmmmmmmmmmmhmlmmlmmmmllmmllmmmmmmhmmmmlmmmhllmmmllmfffmmlllmlmmlmllllllllmmmmhmmmmlmmlmmlmmmllmmmmmhmmmmlmmlmllmmllllmmmmhmllmlmmmmmlmmllllmmmmhmlmmlmmmmmlmmmllmmmmmhmlmmlmmlfllmmllllmmmmhmmmmmmmmmmlmmmmmmmmmmhmmmmlmmlmllmmllllmmmmhmmmmlmmlmmmmmllllmmmmhmlmmlmmlmllmmmhllmmmhhmmmmmmmmmmmmmmlmmmmmhhmmmmlmmmmmlmmmlmmmmmmhmmmmlmmmmmlmmmllmmmmmhmllmlmllmllmmllllmmmmhmlmmlmmlmmmmmmllmfmfmmmllmlmllfllmlmlllmmmmhmmmmlmmmmmlmmmlmlmhmhmmmmmmmmmhmlmmmmmmmmmmhmmmmmmlmmllmmllllmmmmmlmmmmmmhmmlmlllllmmmhmmllmmmmmmllmlllllhhmhmmmmhmmmmhmlmmmlmlmmmhmllmmhmllmlnmlmlllmmmhmmmmmhmmmmmlmmlmlmhhhhhhhhhmhhmhhmhhhmmmmmmhmmmmhhmmmmmlmmmmmmmmmmhmmmmlmmlmllmmmlllmmmmhmmmmlmmmmmlmmmlmlmmmmmmmmmmmhmmmlmmmlmmmmmmhmmmmmmmmmmlmmmlmmmhhhmmmmhmmmmhmlmmmmmmmmmmmmmmmmmmmmmlmmmmmlmmmmmmmmmlmllmmmmmmmmhmmmmmmmhmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmlmmmmfmmmlmllmlmmhhmhhhhhhhmmhmmlmmmmmmmmmmmlmmmlmmmmmmmmlmlmmmmlmmmmmmmmmmmmhmmlmmmmmmmmmmllmmmmmhmmmmmmmmmmhmmlmmmmmmmmlmllmmmlmmmmmmmmmmmmhmmlmmlmmlmmmmmlmmmmmmmhhmmmmmmmhmmlmhmhhmhmmmhmhmmmmmmmmmmmmmmmmmmlmmmmmmmmlmmlmlmlmmmmmmmmmmmmmmmlmffmfmmmmmlmmlmlmmmmmmmmmmmmmmmmmmmmhmmmmmlmmmmlmmmmmmmmmmllmmmllmmmmmmmmmmlmmmlmmmmmmlmlmllmllmmmmhmmmmmmmmmmmlmmmmmmmmllllmmlllllmmlllllllmllmmhmhhmmmmmmmmmmmmmmhhmmmmmmhmmmlmmmmmlmlllllmmmlmmmmmlmmllllmmmlmmmmmmmmmmmmmmmlmmmmmmmmmmmmmmmmmhhmhmmmmmmmhmmllmlmmlllllmmlllmlmmlmlmmlflllflmlllllfmlmlllllllllllllllhmmmhmmhmmhmmmmhhmhmmmhhhhmmmmhmmmmmhmmmmmlmmmmmmmmmlmmmhhmmmmmmmmmlmlmlmmlmmmmmllmlmmmmmmmmmlmmmmhmmmmmmhmmmmlmlmmlmlmmmllmlllmllmllmlmlmmmmmmhmhmmmmmmlmmmlmlmlmllmlmmmmmhmmmmmmmhhmmhmmmhhmmmlmlmmmmmmmmmmmllmlllmmmmlmlmmmmlmlllmlhmmmlmmlllllllllmlmmmmmmlmmmmlmmmmmmmmmmmmmmllmmmlmmmlmmlmmmmmmmhmmhmmmhhhmmmmmhhhmmmmmmmmmmmmmmmmmmmmmmmhmmhmmmhhhhhhhmhmhmmmmmmhmmmmhmmmmmmmmhmmhmmhmhmmhhmmmmmhhhmmmmmmhmmmmhmhmmhmmmhmmhmmhmmmmhhmhmhmmmhmmmmmmmhmmmhmmmmmmmmhmmhmmhmmmmhhmmmhmmhhhmhmmhhhmmmmmmmmmmmmmmmhmmmmmlmmmmmmmhmmmmmmllmmmlmmhmmmmmmmmmmmhmmhmhmhhhmhmhmmhhhhmmmmhmmmmmmmmmmmmmhmmhmmhmmmmhhmmmmmhhhmmmmmmmmmmmmmmmmmmmmmmhhmmhmmmmhhmmmmmmmmhmmmmmmmmmmmmmmmmlmlmmmmmmmlmlmmmllmhlhmmmlllllmllmlmlmllmlmmmmmhmmhmmmhhhmmmhmmhmmmmlmmmhlmmmmmmlmlllmllmlmmlmlhmmmmmhmhmmmlmlllmmlmlmmmllmlmmmmmmmmmmmlmmmmmmmmmmmhmmmlmmmllmmlmmlllmllllmmlmlllfmmfflflmmlmllfmlmllllmllllmlllmllmlmmlmlmmmlmmmmhmmmlmlllmmlmlllmllllllmlmlllllllllllllllmllmllllmlllllllllllnlllllllllnlnllmlllllmllllllllllllllllllllllmllmmlmlllmlmlllmlmmlmlllllmlllllllllllllllllllllllllllllllmmllllllllllllllllllmmllmlmmllllllllllllllllmllllmllmlllllmlllllmllmllfmlllmmllllllmlmllfmllllllllmllllllmllmlmmmmllmmlmlmmmmmmmllmmmllllmllllmlmmmmlmmmmlmllllmlllllllhmmmlhmllllllmmllllllllmmllllllllllllllllllllllmlllllllllllllmlmlllllllllllllllmmlmllllmllllllllllllllmllmlmllmllmmlmlmlmmlmlllllmlllllllllmlllmllmllmlflfmmfflfmhmmmlffmlmflllmlmlllllllllllllllllnlnlnlllllllllllllllllllllhhhhmmmmhmhmmhmlmmmmmmhhhhmmmmhmhmmhmlmmmlmmmmmmhmmmmlmmmmmlmmmmlmmmmmhmmmmlmmmmmlmmmmmmmmlmhmmmmlmmlmllmmmhlmmhmmmmmmmmmmmmmlmmmmmmhhhhmmmmmmhmmhmlmmmlmmhhhhhhmmhmhmmmmlmhmmmmhhhhhmmmhmhmmmmlmhmmhmhhmhmlllmmmmmmllmmmlmlmmmhmmmmmmmmmmmlmmmmllhmhhmmmmhhhmmmmmmmmmmmmmmmmllmmmmmlmllmmmlllmmmhmmmmhmmmmmllmmmlmlmmmmhmmmmmmmlmllmmmmmmmmlmmlllmmmmlmllmmmhllmmhmmlmlmmmmmlmmmmmmhhmmmmmmmmmmmmmmllmmmmmmmmmmmmmmmmhhmmmmmmmmmmmmmmmmmmmmhmmmmlmmhmmlmmmhhmmmmlmmmmmlmmmlmmmmfmmllmmmmmmmllmmmlllmmmmmmmmmmmmmmmlmmmlmlmmmmmmmmhmmmlmmlmmmmmmmmmmmmllmmmmlmllmmmmllmmmmmlllmmmllmllmmlmllmmmmmmmlmmmmlmllmmmmlmmmmmllllmhmllmllmmlmllmlmhmlmlmmmllmlllllllllmmmmmlmmmlllmmmlmmmmmlmmmlmlmmmlmhmmmmmmmmllmmmlhhmmhmmmmmmmmmmlmmmmmmmmmlllmmmlmhmmhmmmmmmlmmmlmhmmhmmmlmmlmmllmhmmmmmmmmmlmmmlmhmmmmmmmmmlmmmlmmmmmlmmmlllmlllmmmmmlmmlllllmmlmmmhmmmmmmmlmmmlmmmmmmlmllllmmllmmmmhmmmmmmlmmllmmmmmmmmmmllmmmlmmlmmlmmlllllmlllmlmmlmmhlllmmmllmlmmmmmmlhmlmlmmmmmmmmhmmmmmmmmmmmmmmmmmmmmmhmlmhmmhmmmmhmmmmmlmmmmmllmllllmlllmmmmmmmmmmmlmmllmmmmmmmmmmlllmmllmmmmllmlllllmlllmlmmlllllmllmmlmmmmmmmmllllmmmlmmlmlllllllllmlllmlmmlllllllmmllnllllllllllllllllllllfllllllllllnllllllllnllllnlllllllflmlllflmmlllllllllnlllllllmlmlmmlmmmmlflmhhmmmmmhmmmmmlmlmmlmlmllllmlmlmmlmlmmlmlmhhmmmfmhhmmlmlmmmmlllmllllmlmmmmmhmmmmmmmmmlmmmhmmhmlllllmhlmhhhmmmlnlllllmllflflfmmfflflfmlmlfflllllllllllllnllllnmllllfnfmmlllflfmlmlffllllnlllllllflllllnlllflflflmfllfllmlmlffmlllnllllllllnllllllllllflfmmfllflfhlmlffmllflllllllllnllllnlllllllmlmlmlllmmlmlllllllnllllllllllllllllllllllllllllllmlllllllllnlllllllmlllmllmlmmlmlmmmlmlllmmmmmlllmmmlllmlllllnllllnlllllllflmlllmlmmlmlllllllnlllllllllllmllmllmlllllmllllmmmlmlllllllllllllllllllllllllmllllmmlmmllmmlmllllllllllllllllllllllmllmllllllllllllmlllllllllllllllllllllllllllllllllllllllmmlmllllllllllllllllllllllllmlllllllllllllmlllllllllmllllllmlllllllmlmmlllllmlmlllmmlmlllllllnlllllllmlllmllmlmmlllmmmlmlllmmlmllllmllllllllllllllmllmllllflflmmllflfmlhmfllmmlllllllllllllllllllmlllllllmllmmmlllllllllnlmlllllllllllllllmllllmmlllllmmllllllllllllllllllllllllmllflflflmfllflmmlmlfflllllllllllllnllllllnlmllllllllllllllllllllllnllllllllnlllllmllmlllllllmllllmllllllllmlmllmlllllllllllllmlllllllmlllmmlmlllllllllllllllllllllnlllmllllllllllllllllllllllllmlllllllllllllllmllllmlllllllllmllllmllllllllmlmhhhhmhhhhhmmmmmhhhhhhhhhmhmmmhmmmhmhhmhmhhmmmmmmhhhhhmhmmhmmhmmmhhmhhmhhmhmmhmmmmmmmmmmmmmmmmmmlmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmhhhhmmmmmmmmmmmmmmmmmmmmmmmmmmhhhmhmmhhhmmmmhmmmmmmmmmhmmmhmhhmmmmmmmmmmmhmmmmmmhmmmmmmmmmmmmmmmmmmmmmmmmmmmmmlllllllmmmlmllmlmmhmmmmmmmmmmmmmmmhmmmmmmmmmmmmmmmmmmmmmmmmmmmhhlmmmmmmmmmmmmmmmmmmmmmmhmhmmmmmmlmmmmmmmmhmmmmmmfllmlllmllflflfmmfffflfmlmfffmmfflflllllllllllllmllflflfmmflfflfmlmlffmllfllllllllfllllllmllflflfmmfllflfmlmfffmmlfllllllllllmlmmlmmlfmmlfmmlllllfhlhmlfmmmllllmllllmmmmmmmhhmmmhmfhhfmfmmmhmhmmfmmhmmmmmmmmmllmllllmmlflllfhmfllflfmmmmmlmmmlllllllllllmmmmlmmllmllfmlllllllmlmllfmmllllllllmllllllllmmllllllmmllllllmlmllfmmllllmlllmlllllmllmllflllfmmlllllfhlmlllmmlllllllllllllllllmllllllllllfllllmlllllllllllllllllmmmmmmlmmmfmmmfmmfmllmfmmmmmfmmmmlllmmmmlllllllmmmmlmlllmmlmllllmlmlmfmmlllllllllllllmlllllllllllllllllllllmlllllllllllllllflmmlhlhmlflflfmhfffflmmmmfffmmmflllllmmmllmmlllmmllmlllmlllllllmlmlllmmlllllllllllllllllllllmlllmlllllnlllllllllllnlllllllflmmmmlhmmfmlmfmmflffllmmmmmfmmmflmmmmmmmflmmlllmmlflllfmmflfflfmlmfffmmlflfllllllllllmlllllmllllmlllllllmlmlllllllllllllllllmmmllmmllmllllmllllllllmlllllmllllmlllhlllllllllllmlllllllllnlllmllllllllllllllllllllllmlllmlllllllllllmlmllllllllllllllllnlllllllllllllllllllllllllllllllllllllllmlllmllmllmlmlmmhmlmmlmmmmmmlmmmllllmlmllmlmmmmlmmllmflfmhflmfmmhmhfffmmmmlllmlmllllllmllmllflllfmmlllllmmmmlllmlllllllllllllllmllmlllllllmmlllllmmmmlmlmmmlllllllllmlllmllmllmlllfmmllmfmmmmmmlfmmmmlllmlllllllllllmllllllfmmlllflmmlhllfmllllllllllllllmmmlmmmllmlmmmlllmlmmlmllfmlmllllllllmlllmlllmmmlllllmhlllllmmlmllfmlmmlllllllllllllllmllllmllmmllllllmlmllllllllllllllllllllllllllllllmmlllfllmlhllllllllllllllllllllllllmllllllmllllllmlmllllllllllllllmllllllllllllllllmllllllmlmlllllllllllllllmmmmmmmmmmmmmlmmmlmmmmmmmmmllmmmmmlmmmmmmlllllllllllllllmmlllllmmlmllllllllllllllllllllllllllllllmmlllllmmlmlllllllllllllll",
      exA: [3, 0],
      exB: [0, 75],
      measureEx: [[3, "numDate"], [2, "num"], [3, "exA"], [0, "exB"]],
      budget: 13,
      measures: 39,
      words: {
        docs: ["Nationally Determined Contribution", "National Adaptation Plan", "Climate Change Strategy", "National Biodiversity Strategy and Action Plan", "Land Degradation Neutrality National Strategy", "Food Security Programme"],
        globe: ["Sustainable use", "Biodiversity planning and finance", "Green economy", "Pollution management", "Restoration", "Biodiversity awareness and knowledge", "Protected areas and other conservation measures", "Biosafety", "Access and benefit sharing"],
        themesAligned: ["Climate and land resilience planning systems", "Governance, finance, and information delivery platforms", "Sustainable agriculture and ecosystem stewardship links"],
        themesApart: ["Production expansion and biodiversity land claims", "Agricultural water demand and basin safeguards", "Infrastructure and transport siting overlaps"],
        parts: [["Goal", "Ensure that all areas of high biodiversity importance are identified and brought under participatory, integrated and biodiversity-inclusive spatial planning and management processes by 2030.", "To ensure new national road construction can withstand the impacts of climate change"], ["Action", "Identify all areas of high biodiversity importance; bring these areas under participatory, integrated and biodiversity-inclusive spatial planning and management processes; ensure effective and equitable management; address key drivers of land-use and sea-use change; bring natural habitat loss close to zero.", "Construct new national roads using climate-resilient designs"], ["Ecosystem", "Areas of high biodiversity importance; land-use and sea-use areas; natural habitats.", "National road infrastructure"], ["Audience", "Not explicitly specified in the target.", "Not explicitly specified"], ["Outcome", "All areas of high biodiversity importance are under participatory, integrated and biodiversity-inclusive spatial planning and management processes, with effective and equitable management addressing key drivers of land-use and sea-use change, and natural habitat loss brought close to zero.", "New national roads are built with climate-resilient designs and are able to withstand the impacts of climate change"]],
        exA: {"label": "Target 1", "text": "By 2030, ensure that all areas of high biodiversity importance are identified and brought under participatory, integrated and biodiversity-inclusive spatial planning and management processes, with effective and equitable management addressing key drivers of land-use and sea-use change, and with natural habitat loss brought close to zero.", "date": ["By 2030"]},
        exB: {"label": "Infrastructure 7", "text": "New national road construction with climate-resilient designs to withstand the impacts of climate change"},
        numDate: {"label": "Target 16", "text": "By 2030, reduce overconsumption and waste generation by at least 30% by promoting sustainable consumption choices.", "num": ["at least 30%"], "date": ["By 2030"]},
        num: {"label": "Objective 2 (Adaptation)", "text": "Demarcate and protect 60% of major water sources in all major basins to strengthen water resilience", "num": ["60%"]},
        captions: [["Extraction · Country X", "Country X: 6 policy documents, read in full."], ["Extraction · Country X", "Page by page; forewords and annexes set aside."], ["Extraction · Country X", "250 targets from Country X's documents, word for word."], ["Extraction · Country X", "Every figure, year and framework traced to its source."], ["Human step", "A reviewer keeps, edits or adds targets."], ["Analysis · Country X", "44 of Country X's 250 targets carry a number or a date."], ["Analysis · Country X", "Each target placed in a category of the selected lens."], ["Analysis · Country X", "23,353 target pairs: every target against every target in the other documents."], ["Analysis · Agent 1", "Each target broken into 5 parts before any comparison."], ["Analysis · Agent 2", "Each pair rated from the two targets' texts."], ["Synthesis · Country X", "Across Country X's policies, 54% of target pairs are aligned; 1% show potential misalignment."], ["Synthesis · Country X", "Aligned and potentially misaligned pairs grouped into recurring themes."], ["Human step", "Each AI explanation can be rated with a thumb and a note."], ["Level 2 · Finance · Country X", "216 of Country X's 250 targets align with at least one of 13 reviewed budget programmes."], ["Level 3 · Implementation · Country X", "242 of Country X's 250 targets align with at least one of 39 reported measures."]],
        found: "“2030” found in the source text",
        sourceCbd: "",
        budgetFoot: "13 reviewed budget programmes (Biodiversity Expenditure Review)",
        measuresFoot: "39 reported measures (Biennial Transparency Report)",
        why: "Delivery & coordination",
      },
    },
    // END countryx
  };
  var EXAMPLE = EXAMPLES[document.documentElement.getAttribute("data-example")] || EXAMPLES.mongolia;
  var TXT = Object.assign({}, WORDS[LANG] || WORDS.en, EXAMPLE.words || {});
  function fmt(n) { return n.toLocaleString(LOCALE); }
  /** A share as the brief prints it: whole percent, "<1%" for a sliver. */
  function pctText(share) {
    var f = function (v) { return v.toLocaleString(LOCALE, { style: "percent", maximumFractionDigits: 0 }); };
    return share > 0 && share < 0.005 ? "&lt;" + f(0.01) : f(share);
  }

  var DOC_COUNTS = EXAMPLE.docCounts;
  var DOCS = DOC_COUNTS.map(function (n, i) { return [TXT.docs[i], n]; });
  var PER_TARGET = EXAMPLE.perTarget;
  function countOnes(str) { return str.split("").filter(function (c) { return c === "1"; }).length; }
  var FINANCE = PER_TARGET.fin.map(countOnes);
  var IMPLEMENTATION = PER_TARGET.imp.map(countOnes);
  var MEASURE = TXT.measure.map(function (name, i) { return [name, EXAMPLE.measure[i]]; });
  var GLOBE = EXAMPLE.globe.map(function (n, i) { return [TXT.globe[i], n]; });
  var TONES = [
    [TXT.tones[0], EXAMPLE.tones[0], GREEN],
    [TXT.tones[1], EXAMPLE.tones[1], GREY],
    [TXT.tones[2], EXAMPLE.tones[2], RED],
    [TXT.tones[3], EXAMPLE.tones[3], NONE],
  ];
  var THEMES_ALIGNED = EXAMPLE.themesAligned.map(function (n, i) { return [TXT.themesAligned[i], n]; });
  var THEMES_APART = EXAMPLE.themesApart.map(function (n, i) { return [TXT.themesApart[i], n]; });
  var RATINGS = EXAMPLE.ratings;
  var PARTS = TXT.parts;
  // The worked example's two targets, and one real target per measurable
  // group; the marked phrases are the ones the analysis recorded as a
  // number or a date.
  function exampleTarget(at, words) {
    return { doc: at[0], i: at[1], label: words.label, text: words.text, num: words.num || [], date: words.date || [] };
  }
  var EX_A = exampleTarget(EXAMPLE.exA, TXT.exA);
  var EX_B = exampleTarget(EXAMPLE.exB, TXT.exB);
  var MEASURE_EX = EXAMPLE.measureEx.map(function (m) { return exampleTarget([m[0], -1], TXT[m[1]]); });

  var CAPTIONS = TXT.captions;

  function seeded(seed) {
    var s = seed | 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ── Particles ──────────────────────────────────────────────────────
  var targets = [];
  DOCS.forEach(function (d, di) {
    for (var i = 0; i < d[1]; i++) {
      targets.push({
        doc: di,
        i: i,
        measure: +PER_TARGET.measure[di][i],
        globe: +PER_TARGET.globe[di][i],
        fin: PER_TARGET.fin[di][i] === "1",
        imp: PER_TARGET.imp[di][i] === "1",
        // The worked example's two targets.
        ex: (di === EX_A.doc && i === EX_A.i) || (di === EX_B.doc && i === EX_B.i),
      });
    }
  });

  var pairs = [];
  TONES.forEach(function (tone, ti) {
    for (var n = 0; n < tone[1]; n++) pairs.push({ tone: ti, band: 0, theme: -1 });
  });
  // The recurring themes' dots (band 1 aligned, 2 potential misalignment):
  // one per target pair a theme counts. Aligned themes may count the same
  // pair, so their dots can outnumber the aligned pairs; the extra dots are
  // taken from the pairs the themes leave out (partial, then no clear
  // relationship).
  (function () {
    var byTone = [[], [], [], []];
    pairs.forEach(function (p, pi) { byTone[p.tone].push(pi); });
    var spare = byTone[1].concat(byTone[3]), s = 0;
    function fill(groups, own, band) {
      var k = 0;
      groups.forEach(function (g, gi) {
        for (var n = 0; n < g[1]; n++) {
          var pi = k < own.length ? own[k++] : spare[s++];
          if (pi === undefined) return;
          pairs[pi].band = band;
          pairs[pi].theme = gi;
        }
      });
    }
    fill(THEMES_ALIGNED, byTone[0], 1);
    fill(THEMES_APART, byTone[2], 2);
  })();
  // A fixed scatter order for the unsorted field, and the two targets each
  // pair springs from in the compare scene.
  var rand = seeded(7919);
  var perm = pairs.map(function (_, i) { return i; });
  for (var i = perm.length - 1; i > 0; i--) {
    var j = Math.floor(rand() * (i + 1));
    var tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
  }
  var slot = new Int32Array(pairs.length);
  perm.forEach(function (p, s) { slot[p] = s; });
  var spring = pairs.map(function () {
    var a = Math.floor(rand() * targets.length);
    var b = Math.floor(rand() * targets.length);
    while (targets[b].doc === targets[a].doc) b = Math.floor(rand() * targets.length);
    return [a, b];
  });

  // ── The comparison triangle ─────────────────────────────────────────
  // One cell per target pair: for documents i < j, row r (a target of i)
  // and column c (a target of j). Each pair's particle takes a cell with its
  // own rating, so a pair keeps its colour from the triangle to the groups.
  var BLOCKS = [];
  (function () {
    var k = 0;
    for (var i = 0; i < DOCS.length; i++) {
      for (var j = i + 1; j < DOCS.length; j++) {
        BLOCKS.push({ i: i, j: j, start: k });
        k += DOCS[i][1] * DOCS[j][1];
      }
    }
  })();
  var cellBlock = new Uint8Array(RATINGS.length);
  var cellR = new Uint8Array(RATINGS.length);
  var cellC = new Uint8Array(RATINGS.length);
  // The first example target's cells (its row and its column) and the
  // example pair's cell, whichever of its two documents comes first.
  var exCell = new Uint8Array(RATINGS.length);
  var EX_PAIR = -1;
  BLOCKS.forEach(function (blk, bi) {
    var rows = DOCS[blk.i][1], cols = DOCS[blk.j][1];
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var ci = blk.start + r * cols + c;
        cellBlock[ci] = bi; cellR[ci] = r; cellC[ci] = c;
        if ((blk.i === EX_A.doc && r === EX_A.i) || (blk.j === EX_A.doc && c === EX_A.i)) exCell[ci] = 1;
        if ((blk.i === EX_A.doc && blk.j === EX_B.doc && r === EX_A.i && c === EX_B.i) ||
            (blk.i === EX_B.doc && blk.j === EX_A.doc && r === EX_B.i && c === EX_A.i)) EX_PAIR = ci;
      }
    }
  });
  var TONE_OF = { h: 0, m: 0, l: 1, f: 2, n: 3 };
  // The rating scale, as the comparison step shows it: strong and moderate
  // alignment apart, before the overall picture counts both as aligned.
  var LEVEL_INK = { h: GREEN, m: GREEN_MID, l: GREY, n: NONE, f: RED };
  var LEVELS = [["h", "strong alignment"], ["m", "moderate alignment"], ["l", "partial alignment"], ["n", "no clear relationship"], ["f", "potential misalignment"]];
  var LEVEL_COUNT = { h: 0, m: 0, l: 0, n: 0, f: 0 };
  for (var lc = 0; lc < RATINGS.length; lc++) LEVEL_COUNT[RATINGS.charAt(lc)] += 1;
  var cellOf = new Int32Array(pairs.length);
  var pairAt = new Int32Array(RATINGS.length);
  (function () {
    var byTone = [[], [], [], []];
    for (var c = 0; c < RATINGS.length; c++) byTone[TONE_OF[RATINGS.charAt(c)]].push(c);
    // Shuffled within a rating, so the later groupings draw on the whole
    // triangle rather than on its first blocks.
    var r2 = seeded(4211);
    byTone.forEach(function (list) {
      for (var i = list.length - 1; i > 0; i--) {
        var j = Math.floor(r2() * (i + 1));
        var t = list[i]; list[i] = list[j]; list[j] = t;
      }
    });
    var seen = [0, 0, 0, 0];
    pairs.forEach(function (p, pi) {
      var ci = byTone[p.tone][seen[p.tone]++];
      cellOf[pi] = ci;
      pairAt[ci] = pi;
    });
  })();

  // Current and target states: x, y, r, alpha, colour per particle.
  function stateArrays(n) {
    return { x: new Float32Array(n), y: new Float32Array(n), r: new Float32Array(n), a: new Float32Array(n), c: new Array(n) };
  }
  var T0 = stateArrays(targets.length), T1 = stateArrays(targets.length);
  var P0 = stateArrays(pairs.length), P1 = stateArrays(pairs.length);
  var ring = new Uint8Array(targets.length);
  // Rings on single target pairs (the worked example's cell), and outlines
  // around one block of pairs.
  var marks = [];
  var outlines = [];
  var lines = { a0: 0, a1: 0, kept: false };

  // ── Canvas ─────────────────────────────────────────────────────────
  var wrap, canvas, ctx, labelsEl, capEl, W = 0, H = 0, step = -1, start = 0, frame = 0;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function box() {
    var left = 56, right = 56, top = 176, bottom = 110;
    return { x: left, y: top, w: Math.max(200, W - left - right), h: Math.max(160, H - top - bottom) };
  }

  function docColumns(b, compact) {
    var cols = [];
    var colW = b.w / DOCS.length;
    // Five targets a row; more where the largest document would run past
    // nine rows.
    var perRow = Math.max(5, Math.ceil(Math.max.apply(null, DOC_COUNTS) / 9));
    var pitch = compact ? Math.min(7, (colW - 12) / 8) : Math.min(15, (colW - 18) / perRow);
    DOCS.forEach(function (d, di) {
      cols.push({ x: b.x + di * colW + 6, y: b.y + (compact ? 22 : 72), w: colW - 12, pitch: pitch, perRow: compact ? 8 : perRow });
    });
    return cols;
  }

  function place(state, i, x, y, r, a, c) {
    state.x[i] = x; state.y[i] = y; state.r[i] = r; state.a[i] = a; state.c[i] = c;
  }

  /** Groups side by side in a box, one dot per unit, like the brief's field. */
  function fieldGroups(counts, b) {
    var total = counts.reduce(function (s, c) { return s + c; }, 0);
    var gap = 2;
    var pitch = Math.sqrt((b.w * b.h) / Math.max(1, total));
    for (var k = 0; k < 400; k++) {
      var rows = Math.max(1, Math.floor(b.h / pitch));
      var cols = counts.reduce(function (s, c) { return s + Math.ceil(c / rows); }, 0);
      if (cols * pitch + (counts.length - 1) * gap * pitch <= b.w) break;
      pitch *= 0.985;
    }
    var rowsN = Math.max(1, Math.floor(b.h / pitch));
    var out = [], x = b.x;
    counts.forEach(function (c) {
      var x0 = x;
      out.push({ x0: x0, x1: x0 + Math.ceil(c / rowsN) * pitch, rows: rowsN, pitch: pitch });
      x += Math.ceil(c / rowsN) * pitch + gap * pitch;
    });
    return out;
  }

  function fieldPos(group, n, b) {
    var col = Math.floor(n / group.rows), row = n % group.rows;
    return [group.x0 + col * group.pitch + group.pitch / 2, b.y + row * group.pitch + group.pitch / 2];
  }

  /** The comparison triangle in the box: each document's targets along the
   *  diagonal, its pairs with later documents to the right, with earlier
   *  ones above; a document is never compared with itself. */
  function triangle(b) {
    var gapPx = 6, left = 170;
    var gaps = DOCS.length - 1;
    var side = Math.max(160, Math.min(b.w - left, b.h - 44));
    var pitch = (side - gaps * gapPx) / targets.length;
    var x0 = b.x + left + Math.max(0, (b.w - left - side) / 2);
    var off = [], acc = 0;
    DOCS.forEach(function (d, di) { off.push(acc * pitch + di * gapPx); acc += d[1]; });
    return { x0: x0, y0: b.y + 20, side: side, pitch: pitch, off: off };
  }

  function cellXY(M, ci) {
    var blk = BLOCKS[cellBlock[ci]];
    return [M.x0 + M.off[blk.j] + cellC[ci] * M.pitch + M.pitch / 2, M.y0 + M.off[blk.i] + cellR[ci] * M.pitch + M.pitch / 2];
  }

  function diagXY(M, t) {
    return [M.x0 + M.off[t.doc] + t.i * M.pitch + M.pitch / 2, M.y0 + M.off[t.doc] + t.i * M.pitch + M.pitch / 2];
  }

  /** Clusters in a wrapping row, each a small grid, with its label above;
   *  `below` keeps room under each cluster (for an example). */
  function clusters(groups, b, pitch, opts) {
    var o = opts || {};
    var minW = o.minW || 110, gap = o.gap || 36, below = o.below || 0;
    var out = [], x = b.x, y = b.y + 64, rowH = 0;
    groups.forEach(function (g) {
      var n = g[1];
      var cols = Math.min(o.maxCols || Infinity, Math.max(3, Math.ceil(Math.sqrt(n * 1.8))));
      var w = Math.max(cols * pitch, minW), h = Math.ceil(n / cols) * pitch;
      if (x + w > b.x + b.w && x > b.x) { x = b.x; y += rowH + below + 78; rowH = 0; }
      out.push({ x: x, y: y, cols: cols, pitch: pitch, w: w, h: h, name: g[0], n: n });
      x += w + gap; rowH = Math.max(rowH, h);
    });
    return out;
  }

  /** Step 6's four groups side by side, each wide enough for its card;
   *  where they do not fit in one row, four equal columns, the largest
   *  group running taller, so every card stays above the controls. */
  function measureClusters(b) {
    var o = { minW: 176, gap: 22, below: 150 };
    var cl = clusters(MEASURE, b, 13, o);
    if (cl[cl.length - 1].y === cl[0].y) return cl;
    var colW = (b.w - (MEASURE.length - 1) * o.gap) / MEASURE.length - 0.5;
    return clusters(MEASURE, b, 13, { minW: colW, gap: o.gap, below: o.below, maxCols: Math.floor(colW / 13) });
  }

  function esc(text) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  /** A target's text with its recorded number and date phrases marked. */
  function marked(ex) {
    var html = esc(ex.text);
    ex.num.forEach(function (ph) { html = html.replace(esc(ph), '<mark class="num">' + esc(ph) + "</mark>"); });
    ex.date.forEach(function (ph) { html = html.replace(esc(ph), '<mark class="date">' + esc(ph) + "</mark>"); });
    return html;
  }

  /** A quoted target: its document and label, then its words. */
  function quote(ex, body) {
    return '<p class="q-src">' + DOCS[ex.doc][0] + " · <b>" + esc(ex.label) + "</b></p>" +
      '<p class="q-text">' + (body || esc(ex.text)) + "</p>";
  }

  function label(x, y, html, cls, width) {
    return { x: x, y: y, html: html, cls: cls || "", w: width || 0 };
  }


  // ── Scenes ─────────────────────────────────────────────────────────
  function sceneFor(k) {
    var b = box();
    var labs = [];
    var pairAlpha = 0;
    var showEx = document.body.classList.contains("show-example");
    ring.fill(0);
    marks.length = 0;
    outlines.length = 0;
    lines.a1 = k <= 1 ? 1 : 0;
    lines.kept = k === 1;

    // Targets
    if (k <= 4 || k >= 13) {
      var cols = docColumns(b, false);
      targets.forEach(function (t, ti) {
        var col = cols[t.doc];
        var x = col.x + (t.i % col.perRow) * col.pitch + col.pitch / 2;
        var y = col.y + Math.floor(t.i / col.perRow) * col.pitch + col.pitch / 2 + (k <= 1 ? 170 : 0);
        var a = k <= 1 ? 0 : 1;
        var c = INK;
        var r = col.pitch * 0.32;
        if (k === 3) ring[ti] = 1;
        if (k === 4) ring[ti] = 2;
        if (k === 13) { c = t.fin ? BLUE : LINE_DARK; }
        if (k === 14) { c = t.imp ? GREEN : LINE_DARK; }
        if (t.ex && showEx && k >= 2) ring[ti] = 3;
        place(T1, ti, x, y, r, a, c);
      });
      cols.forEach(function (col, di) {
        var count = "";
        if (k >= 2 && k <= 4) count = TXT.targets(DOCS[di][1]);
        if (k === 13) count = TXT.nOf(FINANCE[di], DOCS[di][1]);
        if (k === 14) count = TXT.nOf(IMPLEMENTATION[di], DOCS[di][1]);
        // Narrow columns (laptop widths) set the names a size smaller.
        labs.push(label(col.x, col.y - 10, '<span class="nm">' + DOCS[di][0] + "</span>" + (count ? '<span class="ct">' + count + "</span>" : ""), "sl-doc sl-up" + (col.w < 90 ? " sl-tight" : ""), col.w));
      });
      // Under the documents, the targets the step is about, word for word.
      var tallest = Math.max.apply(null, DOCS.map(function (d) { return Math.ceil(d[1] / cols[0].perRow); }));
      var below = cols[0].y + tallest * cols[0].pitch + 44;
      if (k === 2 && showEx) {
        labs.push(label(b.x, below, '<div class="quotes">' + '<div class="qcard">' + quote(EX_A) + "</div>" + '<div class="qcard">' + quote(EX_B) + "</div></div>", "sl-cards", Math.min(b.w, 760)));
      }
      if (k === 3) {
        var src = MEASURE_EX[2];
        labs.push(label(b.x, below, '<div class="qcard qcard-check">' + quote(src, marked(src)) +
          '<p class="q-check"><span aria-hidden="true">✓</span> ' + TXT.found + '</p>' +
          (TXT.sourceCbd ? '<p class="q-note">' + TXT.sourceCbd + "</p>" : "") + "</div>", "sl-cards", Math.min(b.w, 420)));
      }
      if (k === 13 || k === 14) {
        var n = k === 13 ? EXAMPLE.budget : EXAMPLE.measures;
        var html = "";
        for (var q = 0; q < n; q++) html += '<i style="background:' + (k === 13 ? BLUE : GREEN) + '"></i>';
        labs.push(label(b.x, b.y + b.h - 34, '<span class="squares">' + html + "</span> " + (k === 13 ? TXT.budgetFoot : TXT.measuresFoot), "sl-foot"));
      }
    } else if (k === 5 || k === 6) {
      var groups = k === 5 ? MEASURE : GLOBE;
      var key = k === 5 ? "measure" : "globe";
      var cl = k === 5 ? measureClusters(b) : clusters(groups, b, 12);
      var seen = groups.map(function () { return 0; });
      targets.forEach(function (t, ti) {
        var g = t[key], c = cl[g], n = seen[g]++;
        var x = c.x + (n % c.cols) * c.pitch + c.pitch / 2;
        var y = c.y + Math.floor(n / c.cols) * c.pitch + c.pitch / 2;
        var colr = k === 5 ? (g === 0 ? INK : g === 3 ? LINE_DARK : "#6b7480") : INK;
        place(T1, ti, x, y, c.pitch * 0.34, 1, colr);
        if (t.ex && showEx) ring[ti] = 3;
      });
      cl.forEach(function (c, gi) {
        labs.push(label(c.x, c.y - 8, '<span class="nm"><span class="n">' + c.n + "</span> " + c.name + "</span>", "sl-cluster sl-up", c.w));
        // One real target of the group, its number and date marked, where
        // its column is wide enough to read it.
        if (k === 5 && c.w >= 120) labs.push(label(c.x, c.y + c.h + 16, '<div class="qcard qcard-small">' + quote(MEASURE_EX[gi], marked(MEASURE_EX[gi])) + "</div>", "sl-cards", c.w));
      });
    } else if (k <= 9) {
      // The comparison triangle: each target on the diagonal, its pairs to
      // the right and above.
      var M = triangle(b);
      targets.forEach(function (t, ti) {
        var d = diagXY(M, t);
        place(T1, ti, d[0], d[1], Math.max(1.2, M.pitch * 0.46), 1, INK);
        if (t.ex && showEx) ring[ti] = 3;
      });
      // The documents' names beside their stretch of the diagonal (under the
      // parts cards they would only peek out).
      if (k !== 8) {
        DOCS.forEach(function (doc, di) {
          var x = M.x0 + M.off[di] - 8;
          var y = M.y0 + M.off[di] + (doc[1] * M.pitch) / 2;
          labs.push(label(x, y, '<span class="nm">' + doc[0] + "</span>", "sl-diag", Math.max(80, Math.min(200, x - b.x + 40))));
        });
      }
    } else {
      // Pair scenes: the targets fade out.
      var cc = docColumns(b, true);
      targets.forEach(function (t, ti) {
        var col = cc[t.doc];
        var x = col.x + (t.i % col.perRow) * col.pitch + col.pitch / 2;
        var y = col.y + Math.floor(t.i / col.perRow) * col.pitch + col.pitch / 2;
        place(T1, ti, x, y, col.pitch * 0.32, 0, INK);
      });
    }

    // Pairs
    var fb = { x: b.x, y: b.y + 96, w: b.w, h: b.h - 96 };
    if (k >= 7 && k <= 9) {
      pairAlpha = 1;
      var MT = triangle(b);
      pairs.forEach(function (p, pi) {
        var ci = cellOf[pi], pos = cellXY(MT, ci);
        var colr = LINE_DARK, alpha = 1, size = MT.pitch * 0.36;
        if (k === 7 && showEx && exCell[ci]) { colr = BLUE; size = MT.pitch * 0.5; }
        if (k === 8) alpha = 0.28;
        if (k === 9) colr = LEVEL_INK[RATINGS.charAt(ci)];
        place(P1, pi, pos[0], pos[1], size, alpha, colr);
      });
      var exPos = cellXY(MT, EX_PAIR);
      if (showEx) marks.push({ x: exPos[0], y: exPos[1], r: Math.max(4, MT.pitch * 1.6) });
      var under = MT.y0 + MT.side + 16;
      if (k === 7) {
        // A document's own square stays empty: the note sits in the largest.
        var big = DOC_COUNTS.indexOf(Math.max.apply(null, DOC_COUNTS)), sq = DOCS[big][1] * MT.pitch;
        labs.push(label(MT.x0 + MT.off[big] + sq * 0.55, MT.y0 + MT.off[big] + sq * 0.74, TXT.sameDoc, "sl-note sl-note-r", 150));
        // One block of pairs, outlined: the targets of the example's two
        // documents, the earlier one's as rows, the later one's as columns.
        var rowDoc = Math.min(EX_A.doc, EX_B.doc), colDoc = Math.max(EX_A.doc, EX_B.doc);
        var bx = MT.x0 + MT.off[colDoc], by = MT.y0 + MT.off[rowDoc];
        var bw = DOCS[colDoc][1] * MT.pitch, bh = DOCS[rowDoc][1] * MT.pitch;
        outlines.push({ x: bx - 2, y: by - 2, w: bw + 4, h: bh + 4 });
        labs.push(label(bx + bw + 8, by + bh * 0.72, TXT.block(DOCS[rowDoc][1], DOCS[colDoc][1], DOCS[rowDoc][1] * DOCS[colDoc][1]), "sl-callout sl-callout-mid"));
        var key = '<span class="keyline"><span class="key" style="background:' + LINE_DARK + '"></span>' + TXT.eachDot + '</span>';
        if (showEx) key += '<span class="keyline"><span class="key" style="background:' + BLUE + '"></span>' + TXT.oneTarget(targets.length - DOCS[EX_A.doc][1], DOCS[EX_A.doc][0], EX_A.label) + '</span>';
        labs.push(label(MT.x0 - 150, under, key, "sl-legend sl-legend-small sl-keys"));
      }
      if (k === 8) {
        var rows = PARTS.map(function (row) {
          return "<dt>" + row[0] + "</dt><dd>" + esc(row[1]) + "</dd>";
        }).join("");
        var rowsB = PARTS.map(function (row) {
          return "<dt>" + row[0] + "</dt><dd>" + esc(row[2]) + "</dd>";
        }).join("");
        var cx = b.x + b.w / 2, cy = MT.y0 + MT.side / 2;
        labs.push(label(cx, cy, '<div class="parts2">' +
          '<div class="pcard"><p class="q-src">' + DOCS[EX_A.doc][0] + " · <b>" + EX_A.label + "</b></p><dl>" + rows + "</dl></div>" +
          '<div class="pcard"><p class="q-src">' + DOCS[EX_B.doc][0] + " · <b>" + EX_B.label + "</b></p><dl>" + rowsB + "</dl></div></div>", "sl-center"));
      }
      if (k === 9) {
        var row9 = LEVELS.map(function (lv) {
          return '<span class="keyitem"><span class="key" style="background:' + LEVEL_INK[lv[0]] + '"></span><span class="n">' + fmt(LEVEL_COUNT[lv[0]]) + "</span> " + lv[1] + "</span>";
        }).join("");
        labs.push(label(MT.x0 - 150, under, row9, "sl-legend sl-legend-small sl-keyrow", MT.side + 150));
        if (showEx) {
          labs.push(label(exPos[0] + 14, exPos[1] - 10, '<span class="verdict"><span class="o"></span>' + TXT.verdict + '</span><span class="why">' + TXT.why + '</span>', "sl-callout"));
        }
      }
    } else if (k >= 10 && k <= 12) {
      pairAlpha = 1;
      if (k === 10) {
        var tg = fieldGroups(TONES.map(function (t) { return t[1]; }), fb);
        var seenT = [0, 0, 0, 0];
        pairs.forEach(function (p, pi) {
          var pos = fieldPos(tg[p.tone], seenT[p.tone]++, fb);
          place(P1, pi, pos[0], pos[1], tg[p.tone].pitch * 0.34, 1, TONES[p.tone][2]);
        });
        var total = pairs.length;
        var row = TONES.map(function (t) {
          var txt = pctText(t[1] / total);
          return '<span class="key" style="background:' + t[2] + '"></span><span class="n">' + txt + "</span> " + t[0];
        }).join('<span class="gap"></span>');
        labs.push(label(b.x, fb.y + fb.h + 12, row, "sl-legend"));
      } else {
        // Recurring themes: aligned on the upper band, potential misalignment below.
        var upper = { x: fb.x, y: fb.y + 26, w: fb.w, h: fb.h * 0.52 - 26 };
        var lower = { x: fb.x, y: fb.y + fb.h * 0.52 + 44, w: fb.w * 0.6, h: fb.h * 0.48 - 44 };
        var ga = fieldGroups(THEMES_ALIGNED.map(function (t) { return t[1]; }), upper);
        var gr = fieldGroups(THEMES_APART.map(function (t) { return t[1]; }), lower);
        var sa = [0, 0, 0, 0], sr = [0, 0, 0, 0];
        pairs.forEach(function (p, pi) {
          if (p.band === 1) {
            var pos = fieldPos(ga[p.theme], sa[p.theme]++, upper);
            place(P1, pi, pos[0], pos[1], ga[p.theme].pitch * 0.34, 1, p.theme === 3 ? GREEN_LIGHT : GREEN);
          } else if (p.band === 2) {
            var pos2 = fieldPos(gr[p.theme], sr[p.theme]++, lower);
            place(P1, pi, pos2[0], pos2[1], gr[p.theme].pitch * 0.34, 1, p.theme === 3 ? RED_LIGHT : RED);
          } else {
            place(P1, pi, P0.x[pi], P0.y[pi], P0.r[pi], 0, P0.c[pi] || GREY);
          }
        });
        ga.forEach(function (g, gi) {
          labs.push(label(g.x0, upper.y - 22, gi < 3 ? '<span class="n">' + (gi + 1) + "</span>" : TXT.other, "sl-num"));
        });
        gr.forEach(function (g, gi) {
          labs.push(label(g.x0, lower.y - 22, gi < 3 ? '<span class="n">' + (gi + 1) + "</span>" : TXT.other, "sl-num"));
        });
        var lx = b.x + b.w * 0.64;
        var list = function (items) {
          return items.slice(0, 3).map(function (t, i) {
            return "<li><span class=\"n\">" + (i + 1) + "</span> " + t[0] + " <span class=\"c\">" + fmt(t[1]) + "</span></li>";
          }).join("");
        };
        labs.push(label(lx, lower.y - 4, '<ol class="themes apart">' + list(THEMES_APART) + "</ol>", "sl-list"));
        labs.push(label(b.x, fb.y - 12, '<ol class="themes aligned">' + list(THEMES_ALIGNED) + "</ol>", "sl-list sl-top"));
      }
    }
    if (k < 7 || k > 12) {
      pairs.forEach(function (p, pi) {
        var s = spring[pi];
        var ax = T1.x[s[0]], ay = T1.y[s[0]], bx = T1.x[s[1]], by = T1.y[s[1]];
        place(P1, pi, (ax + bx) / 2, (ay + by) / 2, 0.6, 0, P0.c[pi] || GREY);
      });
      pairAlpha = 0;
    }
    if (k === 4 || k === 12) {
      labs.push(label(b.x, b.y - 58, '<span class="person" aria-hidden="true"></span>', "sl-human"));
    }
    return { labels: labs, pairs: pairAlpha };
  }

  // ── Drawing ────────────────────────────────────────────────────────
  function drawLines(alpha) {
    if (alpha <= 0.01) return;
    var b = box(), colW = b.w / DOCS.length, r = seeded(31);
    ctx.globalAlpha = alpha;
    for (var di = 0; di < DOCS.length; di++) {
      var x = b.x + di * colW + 6, w = colW - 18;
      for (var li = 0; li < 18; li++) {
        var lw = w * (0.55 + r() * 0.42), y = b.y + 72 + li * 11;
        var setAside = li >= 13;
        ctx.fillStyle = lines.kept ? (setAside ? LINE : LINE_DARK) : LINE_DARK;
        ctx.fillRect(x, y, lw, 3.5);
      }
    }
    ctx.globalAlpha = 1;
  }

  function lerp(a, b, e) { return a + (b - a) * e; }

  function draw(p) {
    var e = 1 - Math.pow(1 - p, 3);
    // Labels arrive as the dots settle, on the same clock.
    if (labelsEl) labelsEl.style.opacity = String(Math.max(0, Math.min(1, (p - 0.45) / 0.55)));
    var dpr = Math.max(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawLines(lerp(lines.a0, lines.a1, e));

    // Pairs, batched by colour.
    var batches = {};
    for (var i = 0; i < pairs.length; i++) {
      var a = lerp(P0.a[i], P1.a[i], e);
      if (a < 0.02) continue;
      var key = P1.c[i] + "|" + (Math.round(a * 10) / 10);
      (batches[key] = batches[key] || []).push(i);
    }
    Object.keys(batches).forEach(function (key) {
      var parts = key.split("|");
      ctx.fillStyle = parts[0];
      ctx.globalAlpha = parseFloat(parts[1]);
      ctx.beginPath();
      batches[key].forEach(function (i) {
        var x = lerp(P0.x[i], P1.x[i], e), y = lerp(P0.y[i], P1.y[i], e), r = Math.max(0.5, lerp(P0.r[i], P1.r[i], e));
        if (r >= 1.1) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
        else ctx.rect(x - r, y - r, 2 * r, 2 * r);
      });
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Targets.
    for (var t = 0; t < targets.length; t++) {
      var ta = lerp(T0.a[t], T1.a[t], e);
      if (ta < 0.02) continue;
      var tx = lerp(T0.x[t], T1.x[t], e), ty = lerp(T0.y[t], T1.y[t], e), tr = lerp(T0.r[t], T1.r[t], e);
      ctx.globalAlpha = ta;
      ctx.fillStyle = T1.c[t];
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(1, tr), 0, Math.PI * 2);
      ctx.fill();
      if (ring[t]) {
        ctx.lineWidth = ring[t] === 3 ? 2 : 1;
        ctx.strokeStyle = ring[t] === 2 ? HUMAN : ring[t] === 3 ? BLUE : GREEN;
        ctx.beginPath();
        ctx.arc(tx, ty, Math.max(1, tr) + (ring[t] === 3 ? 4 : 2.5), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Rings on single pairs arrive with the labels.
    var markAlpha = Math.max(0, Math.min(1, (p - 0.45) / 0.55));
    if (markAlpha > 0) {
      ctx.globalAlpha = markAlpha;
      ctx.lineWidth = 2;
      ctx.strokeStyle = BLUE;
      marks.forEach(function (m) {
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.25;
      outlines.forEach(function (o) {
        ctx.strokeRect(o.x, o.y, o.w, o.h);
      });
    }
    ctx.globalAlpha = 1;
  }

  function copy(from, to) {
    to.x.set(from.x); to.y.set(from.y); to.r.set(from.r); to.a.set(from.a);
    for (var i = 0; i < from.c.length; i++) to.c[i] = from.c[i];
  }

  function freeze(p) {
    // Where every particle is now becomes the start of the next move.
    var e = 1 - Math.pow(1 - p, 3);
    for (var i = 0; i < targets.length; i++) {
      T0.x[i] = lerp(T0.x[i], T1.x[i], e); T0.y[i] = lerp(T0.y[i], T1.y[i], e);
      T0.r[i] = lerp(T0.r[i], T1.r[i], e); T0.a[i] = lerp(T0.a[i], T1.a[i], e); T0.c[i] = T1.c[i];
    }
    for (var j = 0; j < pairs.length; j++) {
      P0.x[j] = lerp(P0.x[j], P1.x[j], e); P0.y[j] = lerp(P0.y[j], P1.y[j], e);
      P0.r[j] = lerp(P0.r[j], P1.r[j], e); P0.a[j] = lerp(P0.a[j], P1.a[j], e); P0.c[j] = P1.c[j];
    }
    lines.a0 = lerp(lines.a0, lines.a1, e);
  }

  var progress = 1;
  function run() {
    cancelAnimationFrame(frame);
    if (reduce) { progress = 1; draw(1); return; }
    start = 0;
    var tick = function (now) {
      if (!start) start = now;
      progress = Math.min(1, (now - start) / 1300);
      draw(progress);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }

  function showLabels(list) {
    labelsEl.innerHTML = list
      .map(function (l) {
        var width = l.w ? ";width:" + l.w.toFixed(1) + "px" : "";
        return '<div class="sl ' + l.cls + '" style="left:' + l.x.toFixed(1) + "px;top:" + l.y.toFixed(1) + "px" + width + '">' + l.html + "</div>";
      })
      .join("");
  }

  /** The step's place (from the page) above the step's result. */
  var placeLabel = "";
  function showCaption(k) {
    var c = CAPTIONS[k] || ["", ""];
    capEl.innerHTML = '<p class="sc-phase">' + (placeLabel || c[0]) + '</p><p class="sc-text">' + c[1] + "</p>";
  }

  function go(k, place) {
    if (!canvas) return;
    if (place) placeLabel = place;
    if (step >= 0) freeze(progress);
    step = k;
    var s = sceneFor(k);
    showCaption(k);
    showLabels(s.labels);
    run();
  }

  function resize() {
    W = wrap.clientWidth; H = wrap.clientHeight;
    if (step < 0) return;
    freeze(1);
    var s = sceneFor(step);
    copy(T1, T0); copy(P1, P0); lines.a0 = lines.a1;
    showLabels(s.labels);
    progress = 1;
    draw(1);
  }

  function init() {
    wrap = document.getElementById("mapwrap");
    canvas = document.getElementById("scene");
    labelsEl = document.getElementById("sceneLabels");
    capEl = document.getElementById("sceneCap");
    if (!wrap || !canvas) return;
    ctx = canvas.getContext("2d");
    W = wrap.clientWidth; H = wrap.clientHeight;
    // Everything starts as faint text: the first scene grows out of it.
    var b = box();
    targets.forEach(function (t, i) { place(T0, i, b.x + b.w / 2, b.y + 200, 1, 0, INK); });
    pairs.forEach(function (p, i) { place(P0, i, b.x + b.w / 2, b.y + b.h / 2, 0.6, 0, GREY); });
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(wrap);
    else window.addEventListener("resize", resize);
  }

  window.MethodScene = { init: init, go: go, refresh: function () { if (step >= 0) go(step); } };
})();
