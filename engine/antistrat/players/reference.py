"""Static reference tables: agent classes, country -> VCT league region / ISO code."""

AGENT_CLASS = {
    # duelists
    "jett": "duelist", "raze": "duelist", "phoenix": "duelist", "reyna": "duelist", "yoru": "duelist",
    "neon": "duelist", "iso": "duelist", "waylay": "duelist",
    # initiators
    "sova": "initiator", "breach": "initiator", "skye": "initiator", "kayo": "initiator", "kay/o": "initiator",
    "fade": "initiator", "gekko": "initiator", "tejo": "initiator",
    # controllers
    "brimstone": "controller", "viper": "controller", "omen": "controller", "astra": "controller",
    "harbor": "controller", "clove": "controller", "miks": "controller",
    # sentinels
    "killjoy": "sentinel", "cypher": "sentinel", "sage": "sentinel", "chamber": "sentinel",
    "deadlock": "sentinel", "vyse": "sentinel", "veto": "sentinel",
}

# Country (Liquipedia English name) -> (ISO 3166-1 alpha-2, VCT international league region).
# Region follows Riot's league territories: Americas, EMEA, Pacific, China.
COUNTRIES = {
    # Americas
    "United States": ("US", "Americas"), "Canada": ("CA", "Americas"), "Mexico": ("MX", "Americas"),
    "Brazil": ("BR", "Americas"), "Argentina": ("AR", "Americas"), "Chile": ("CL", "Americas"),
    "Colombia": ("CO", "Americas"), "Peru": ("PE", "Americas"), "Uruguay": ("UY", "Americas"),
    "Venezuela": ("VE", "Americas"), "Ecuador": ("EC", "Americas"), "Bolivia": ("BO", "Americas"),
    "Paraguay": ("PY", "Americas"), "Puerto Rico": ("PR", "Americas"), "Guatemala": ("GT", "Americas"),
    "Costa Rica": ("CR", "Americas"), "Dominican Republic": ("DO", "Americas"), "Panama": ("PA", "Americas"),
    "El Salvador": ("SV", "Americas"), "Honduras": ("HN", "Americas"), "Jamaica": ("JM", "Americas"),
    # EMEA
    "United Kingdom": ("GB", "EMEA"), "England": ("GB", "EMEA"), "Scotland": ("GB", "EMEA"),
    "Wales": ("GB", "EMEA"), "Ireland": ("IE", "EMEA"), "France": ("FR", "EMEA"), "Germany": ("DE", "EMEA"),
    "Spain": ("ES", "EMEA"), "Portugal": ("PT", "EMEA"), "Italy": ("IT", "EMEA"), "Netherlands": ("NL", "EMEA"),
    "Belgium": ("BE", "EMEA"), "Luxembourg": ("LU", "EMEA"), "Switzerland": ("CH", "EMEA"),
    "Austria": ("AT", "EMEA"), "Denmark": ("DK", "EMEA"), "Sweden": ("SE", "EMEA"), "Norway": ("NO", "EMEA"),
    "Finland": ("FI", "EMEA"), "Iceland": ("IS", "EMEA"), "Estonia": ("EE", "EMEA"), "Latvia": ("LV", "EMEA"),
    "Lithuania": ("LT", "EMEA"), "Poland": ("PL", "EMEA"), "Czech Republic": ("CZ", "EMEA"),
    "Czechia": ("CZ", "EMEA"), "Slovakia": ("SK", "EMEA"), "Hungary": ("HU", "EMEA"), "Romania": ("RO", "EMEA"),
    "Bulgaria": ("BG", "EMEA"), "Serbia": ("RS", "EMEA"), "Croatia": ("HR", "EMEA"), "Slovenia": ("SI", "EMEA"),
    "Bosnia and Herzegovina": ("BA", "EMEA"), "North Macedonia": ("MK", "EMEA"), "Montenegro": ("ME", "EMEA"),
    "Albania": ("AL", "EMEA"), "Kosovo": ("XK", "EMEA"), "Greece": ("GR", "EMEA"), "Cyprus": ("CY", "EMEA"),
    "Malta": ("MT", "EMEA"), "Turkey": ("TR", "EMEA"), "Türkiye": ("TR", "EMEA"), "Russia": ("RU", "EMEA"),
    "Ukraine": ("UA", "EMEA"), "Belarus": ("BY", "EMEA"), "Moldova": ("MD", "EMEA"), "Georgia": ("GE", "EMEA"),
    "Armenia": ("AM", "EMEA"), "Azerbaijan": ("AZ", "EMEA"), "Kazakhstan": ("KZ", "EMEA"),
    "Uzbekistan": ("UZ", "EMEA"), "Kyrgyzstan": ("KG", "EMEA"), "Israel": ("IL", "EMEA"),
    "Saudi Arabia": ("SA", "EMEA"), "United Arab Emirates": ("AE", "EMEA"), "Qatar": ("QA", "EMEA"),
    "Kuwait": ("KW", "EMEA"), "Bahrain": ("BH", "EMEA"), "Oman": ("OM", "EMEA"), "Jordan": ("JO", "EMEA"),
    "Lebanon": ("LB", "EMEA"), "Syria": ("SY", "EMEA"), "Iraq": ("IQ", "EMEA"), "Iran": ("IR", "EMEA"),
    "Egypt": ("EG", "EMEA"), "Morocco": ("MA", "EMEA"), "Algeria": ("DZ", "EMEA"), "Tunisia": ("TN", "EMEA"),
    "Libya": ("LY", "EMEA"), "South Africa": ("ZA", "EMEA"), "Nigeria": ("NG", "EMEA"), "Kenya": ("KE", "EMEA"),
    "Palestine": ("PS", "EMEA"), "Yemen": ("YE", "EMEA"),
    # Pacific
    "Japan": ("JP", "Pacific"), "South Korea": ("KR", "Pacific"), "Korea": ("KR", "Pacific"),
    "Taiwan": ("TW", "Pacific"), "Philippines": ("PH", "Pacific"), "Indonesia": ("ID", "Pacific"),
    "Malaysia": ("MY", "Pacific"), "Singapore": ("SG", "Pacific"), "Thailand": ("TH", "Pacific"),
    "Vietnam": ("VN", "Pacific"), "Cambodia": ("KH", "Pacific"), "Laos": ("LA", "Pacific"),
    "Myanmar": ("MM", "Pacific"), "India": ("IN", "Pacific"), "Pakistan": ("PK", "Pacific"),
    "Bangladesh": ("BD", "Pacific"), "Sri Lanka": ("LK", "Pacific"), "Nepal": ("NP", "Pacific"),
    "Mongolia": ("MN", "Pacific"), "Australia": ("AU", "Pacific"), "New Zealand": ("NZ", "Pacific"),
    "Brunei": ("BN", "Pacific"),
    # China league
    "China": ("CN", "China"), "Hong Kong": ("HK", "China"), "Macau": ("MO", "China"), "Macao": ("MO", "China"),
}

# Liquipedia's lowercase flag codes used in the partnered-teams list.
FLAG_CODES = {"uk": "GB", "ptbr": "BR"}


_BY_LOWER = {k.lower(): v for k, v in COUNTRIES.items()}


def country_info(name: str | None) -> tuple[str | None, str | None]:
    """Liquipedia writes some countries in lower case ("thailand", "South korea")."""
    if not name:
        return None, None
    return COUNTRIES.get(name.strip()) or _BY_LOWER.get(name.strip().lower(), (None, None))
