// DEMO DATA ONLY. Hospital names are used as realistic placeholders for the
// prototype; none of these institutions is connected, and every doctor below is
// fictional. In production this comes from each hospital's HMS / ABDM Health
// Facility Registry via the adapter in hms.js.

export const SPECIALTIES = {
  cardiology: "Cardiology",
  dermatology: "Dermatology",
  paediatrics: "Paediatrics",
  orthopaedics: "Orthopaedics",
  gynaecology: "Obstetrics & Gynaecology",
  ent: "ENT",
  ophthalmology: "Ophthalmology",
  general: "General Medicine",
  neurology: "Neurology",
  gastro: "Gastroenterology",
  radiology: "Radiology & Imaging",
  pathology: "Pathology / Lab Tests",
};

export const HOSPITALS = [
  {
    id: "apollo", name: "Apollo Hospitals", type: "hospital", aliases: ["apollo", "apolo"],
    branches: [
      { id: "apollo-del", name: "Indraprastha", city: "New Delhi", aliases: ["indraprastha", "sarita vihar", "delhi", "dilli", "new delhi"] },
      { id: "apollo-che", name: "Greams Road", city: "Chennai", aliases: ["greams road", "greams", "chennai", "madras"] },
      { id: "apollo-kol", name: "Gleneagles", city: "Kolkata", aliases: ["gleneagles", "kolkata", "kolkatta", "calcutta", "bypass"] },
      { id: "apollo-hyd", name: "Jubilee Hills", city: "Hyderabad", aliases: ["jubilee hills", "jubilee", "hyderabad", "haidarabad"] },
    ],
  },
  {
    id: "ruby-general", name: "Ruby General Hospital", type: "hospital", aliases: ["ruby general", "rubi general", "ruby"],
    branches: [{ id: "ruby-kol", name: "Kasba", city: "Kolkata", aliases: ["kasba", "kolkata", "kolkatta"] }],
  },
  {
    id: "ruby-hall", name: "Ruby Hall Clinic", type: "hospital", aliases: ["ruby hall", "rubi hal", "ruby"],
    branches: [{ id: "rubyhall-pune", name: "Sassoon Road", city: "Pune", aliases: ["sassoon road", "pune", "puna"] }],
  },
  {
    id: "amri", name: "AMRI Hospitals", type: "hospital", aliases: ["amri", "amari", "emri"],
    branches: [
      { id: "amri-saltlake", name: "Salt Lake", city: "Kolkata", aliases: ["salt lake", "saltlake", "salt lek", "bidhannagar"] },
      { id: "amri-dhakuria", name: "Dhakuria", city: "Kolkata", aliases: ["dhakuria", "dakuria", "dhakuriya"] },
    ],
  },
  {
    id: "fortis", name: "Fortis Hospital", type: "hospital", aliases: ["fortis", "fortish"],
    branches: [
      { id: "fortis-mohali", name: "Mohali", city: "Mohali", aliases: ["mohali", "chandigarh"] },
      { id: "fortis-blr", name: "Bannerghatta Road", city: "Bengaluru", aliases: ["bannerghatta", "bannerghatta road", "bengaluru", "bangalore", "bengalur"] },
    ],
  },
  {
    id: "manipal", name: "Manipal Hospital", type: "hospital", aliases: ["manipal"],
    branches: [{ id: "manipal-blr", name: "Old Airport Road", city: "Bengaluru", aliases: ["old airport road", "airport road", "bengaluru", "bangalore"] }],
  },
  {
    id: "sterling", name: "Sterling Hospital", type: "hospital", aliases: ["sterling", "sterlin", "starling"],
    branches: [{ id: "sterling-amd", name: "Gurukul Road", city: "Ahmedabad", aliases: ["gurukul", "ahmedabad", "amdavad", "amadavad"] }],
  },
  {
    id: "aster", name: "Aster Medcity", type: "hospital", aliases: ["aster medcity", "aster", "astar"],
    branches: [{ id: "aster-kochi", name: "Cheranalloor", city: "Kochi", aliases: ["cheranalloor", "kochi", "cochin", "ernakulam"] }],
  },
  {
    id: "sum", name: "SUM Hospital", type: "hospital", aliases: ["sum hospital", "sum", "esuem"],
    branches: [{ id: "sum-bbsr", name: "Kalinga Nagar", city: "Bhubaneswar", aliases: ["kalinga nagar", "bhubaneswar", "bhubaneshwar"] }],
  },
  {
    id: "srl", name: "SRL Diagnostics", type: "diagnostic", aliases: ["srl", "es ar el", "srl diagnostic"],
    branches: [{ id: "srl-mum", name: "Andheri West", city: "Mumbai", aliases: ["andheri", "mumbai", "bombay", "bambai"] }],
  },
  {
    id: "medall", name: "Medall Diagnostics", type: "diagnostic", aliases: ["medall", "medal", "medal diagnostic"],
    branches: [{ id: "medall-che", name: "Anna Nagar", city: "Chennai", aliases: ["anna nagar", "chennai", "madras"] }],
  },
];

const MON_SAT = [1, 2, 3, 4, 5, 6];
const MWF = [1, 3, 5];
const TTS = [2, 4, 6];

// roster.sessions are [start, end) in "HH:MM" local (IST); leaveOffsets are days from today.
export const DOCTORS = [
  // Apollo Indraprastha, Delhi
  { id: "d-rsharma", name: "Dr. Ramesh Sharma", aliases: ["sharma", "ramesh sharma", "ramesh"], specialty: "cardiology", branchId: "apollo-del",
    roster: { days: MON_SAT, sessions: [["09:00", "13:00"]], slotMins: 15 }, leaveOffsets: [3] },
  { id: "d-akhan", name: "Dr. Aisha Khan", aliases: ["khan", "aisha khan", "ayesha khan"], specialty: "dermatology", branchId: "apollo-del",
    roster: { days: MON_SAT, sessions: [["14:00", "18:00"]], slotMins: 20 } },
  // Apollo Greams Road, Chennai
  { id: "d-lsubramanian", name: "Dr. Lakshmi Subramanian", aliases: ["subramanian", "lakshmi subramanian", "lakshmi"], specialty: "paediatrics", branchId: "apollo-che",
    roster: { days: MON_SAT, sessions: [["09:30", "12:30"], ["17:00", "19:00"]], slotMins: 15 } },
  { id: "d-kraman", name: "Dr. Karthik Raman", aliases: ["raman", "karthik raman", "karthik"], specialty: "ent", branchId: "apollo-che",
    roster: { days: TTS, sessions: [["10:00", "14:00"]], slotMins: 20 } },
  // Apollo Gleneagles, Kolkata
  { id: "d-aghosh", name: "Dr. Arindam Ghosh", aliases: ["ghosh", "arindam ghosh", "arindam"], specialty: "gastro", branchId: "apollo-kol",
    roster: { days: MON_SAT, sessions: [["11:00", "15:00"]], slotMins: 20 } },
  // Apollo Jubilee Hills, Hyderabad
  { id: "d-ksharma", name: "Dr. Kavita Sharma", aliases: ["sharma", "kavita sharma", "kavita"], specialty: "gynaecology", branchId: "apollo-hyd",
    roster: { days: MON_SAT, sessions: [["10:00", "13:00"]], slotMins: 15 } },
  { id: "d-vreddy", name: "Dr. Venkat Reddy", aliases: ["reddy", "venkat reddy", "venkat", "venkata reddy"], specialty: "cardiology", branchId: "apollo-hyd",
    roster: { days: MON_SAT, sessions: [["09:00", "12:00"], ["16:00", "18:00"]], slotMins: 15 } },
  // Ruby General, Kolkata
  { id: "d-psen", name: "Dr. Partha Sen", aliases: ["sen", "partha sen", "partha"], specialty: "orthopaedics", branchId: "ruby-kol",
    roster: { days: MON_SAT, sessions: [["10:00", "13:00"], ["18:00", "20:00"]], slotMins: 15 } },
  { id: "d-mbanerjee", name: "Dr. Moumita Banerjee", aliases: ["banerjee", "moumita banerjee", "bandyopadhyay", "moumita"], specialty: "paediatrics", branchId: "ruby-kol",
    roster: { days: MWF, sessions: [["09:00", "12:00"]], slotMins: 15 } },
  // AMRI Salt Lake (two Dr. Roys on purpose) and Dhakuria (a third)
  { id: "d-aroy", name: "Dr. Anirban Roy", aliases: ["roy", "ray", "rai", "anirban roy", "anirban"], specialty: "cardiology", branchId: "amri-saltlake",
    roster: { days: MON_SAT, sessions: [["10:00", "14:00"]], slotMins: 20 } },
  { id: "d-sroy", name: "Dr. Sudipta Roy", aliases: ["roy", "ray", "rai", "sudipta roy", "sudipta"], specialty: "dermatology", branchId: "amri-saltlake",
    roster: { days: TTS, sessions: [["16:00", "19:00"]], slotMins: 15 } },
  { id: "d-droy", name: "Dr. Debashis Roy", aliases: ["roy", "ray", "rai", "debashis roy", "debasis"], specialty: "general", branchId: "amri-dhakuria",
    roster: { days: MON_SAT, sessions: [["09:00", "13:00"]], slotMins: 10 } },
  // Ruby Hall Clinic, Pune
  { id: "d-spatil", name: "Dr. Sunil Patil", aliases: ["patil", "sunil patil", "sunil"], specialty: "orthopaedics", branchId: "rubyhall-pune",
    roster: { days: MON_SAT, sessions: [["10:00", "13:00"]], slotMins: 15 } },
  { id: "d-mkulkarni", name: "Dr. Meera Kulkarni", aliases: ["kulkarni", "meera kulkarni", "meera"], specialty: "gynaecology", branchId: "rubyhall-pune",
    roster: { days: MWF, sessions: [["15:00", "18:00"]], slotMins: 20 } },
  // Bengaluru
  { id: "d-agowda", name: "Dr. Anand Gowda", aliases: ["gowda", "anand gowda", "anand", "gauda"], specialty: "neurology", branchId: "manipal-blr",
    roster: { days: MON_SAT, sessions: [["09:00", "12:00"]], slotMins: 20 } },
  { id: "d-shegde", name: "Dr. Shwetha Hegde", aliases: ["hegde", "shwetha hegde", "shweta hegde", "shwetha"], specialty: "dermatology", branchId: "fortis-blr",
    roster: { days: MON_SAT, sessions: [["11:00", "15:00"]], slotMins: 15 } },
  // Fortis Mohali
  { id: "d-gsingh", name: "Dr. Gurpreet Singh", aliases: ["singh", "gurpreet singh", "gurpreet"], specialty: "general", branchId: "fortis-mohali",
    roster: { days: MON_SAT, sessions: [["09:00", "13:00"], ["17:00", "19:00"]], slotMins: 15 } },
  // Sterling Ahmedabad
  { id: "d-hpatel", name: "Dr. Hitesh Patel", aliases: ["patel", "hitesh patel", "hitesh"], specialty: "general", branchId: "sterling-amd",
    roster: { days: MON_SAT, sessions: [["09:30", "13:30"]], slotMins: 15 } },
  { id: "d-nshah", name: "Dr. Nirali Shah", aliases: ["shah", "nirali shah", "nirali"], specialty: "ophthalmology", branchId: "sterling-amd",
    roster: { days: TTS, sessions: [["10:00", "13:00"]], slotMins: 15 } },
  // Aster Medcity Kochi
  { id: "d-tvarghese", name: "Dr. Thomas Varghese", aliases: ["varghese", "thomas varghese", "thomas"], specialty: "cardiology", branchId: "aster-kochi",
    roster: { days: MON_SAT, sessions: [["09:00", "12:00"]], slotMins: 15 } },
  { id: "d-anair", name: "Dr. Anjali Nair", aliases: ["nair", "anjali nair", "anjali"], specialty: "dermatology", branchId: "aster-kochi",
    roster: { days: MON_SAT, sessions: [["14:00", "17:00"]], slotMins: 15 } },
  // SUM Hospital Bhubaneswar
  { id: "d-smohanty", name: "Dr. Subrat Mohanty", aliases: ["mohanty", "subrat mohanty", "subrat"], specialty: "orthopaedics", branchId: "sum-bbsr",
    roster: { days: MON_SAT, sessions: [["10:00", "14:00"]], slotMins: 20 } },
  { id: "d-pdas", name: "Dr. Priyanka Das", aliases: ["das", "priyanka das", "priyanka"], specialty: "gynaecology", branchId: "sum-bbsr",
    roster: { days: MWF, sessions: [["09:00", "12:00"]], slotMins: 15 } },
  // Diagnostic centres: "doctor" = reporting consultant who owns the slot calendar
  { id: "d-rmehta", name: "Dr. Rajesh Mehta", aliases: ["mehta", "rajesh mehta", "rajesh"], specialty: "radiology", branchId: "srl-mum",
    roster: { days: [0, 1, 2, 3, 4, 5, 6], sessions: [["08:00", "20:00"]], slotMins: 30 } },
  { id: "d-skumar", name: "Dr. Senthil Kumar", aliases: ["kumar", "senthil kumar", "senthil"], specialty: "pathology", branchId: "medall-che",
    roster: { days: [0, 1, 2, 3, 4, 5, 6], sessions: [["07:00", "11:00"]], slotMins: 10 } },
];

export function branchById(id) {
  for (const h of HOSPITALS) {
    const b = h.branches.find((x) => x.id === id);
    if (b) return { ...b, hospital: h };
  }
  return null;
}

export function doctorById(id) {
  return DOCTORS.find((d) => d.id === id) || null;
}

export function hospitalById(id) {
  return HOSPITALS.find((h) => h.id === id) || null;
}

export function branchLabel(branchId) {
  const b = branchById(branchId);
  if (!b) return "";
  return b.hospital.branches.length > 1 || b.name !== b.city
    ? `${b.hospital.name}, ${b.name} (${b.city})`
    : `${b.hospital.name}, ${b.city}`;
}
