import { CATEGORY_MAP, DEPARTMENTS, SEVERITY_MAP } from '../utils/constants';
import { getAreaLabel, validateImageFile } from '../utils/format';
import { ApiError, clearStoredToken, getStoredToken, setStoredToken } from './http';
import { fileToDataUrl, getImageRecord, saveImageRecord } from './imageStore';
import { runLocalAiAnalysis } from './mockAi';

const USERS_KEY = 'civicfix_mock_users_v1';
const COMPLAINTS_KEY = 'civicfix_mock_complaints_v1';
const SESSION_USER_KEY = 'civicfix_mock_session_user_v1';

const delay = (ms = 220) => new Promise((resolve) => setTimeout(resolve, ms));

function randomId(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

// Simple browser-side hash for mock dev mode ONLY (real hashing is bcrypt/argon2 on FastAPI).
function hashMockPassword(password) {
  let hash = 5381;
  const str = `civicfix_dev::${password}`;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 33) ^ str.charCodeAt(i);
  }
  return `dev_${(hash >>> 0).toString(16)}`;
}

function makeMockToken(userId) {
  const payload = btoa(JSON.stringify({ sub: userId, role: 'citizen', iat: Date.now() }));
  return `mock.${payload}.sig`;
}

function hoursFromNow(offsetHours) {
  return new Date(Date.now() + offsetHours * 3600 * 1000).toISOString();
}

function createSeedState() {
  const demoUser = {
    id: 'usr_demo_aarav',
    full_name: 'Aarav Sharma',
    email: 'aarav@civicfix.demo',
    phone: '+91 98450 22190',
    password_hash: hashMockPassword('CivicFix@2026'),
    role: 'citizen',
    default_anonymous: true,
    email_notifications: true,
    created_at: hoursFromNow(-240),
  };

  const otherUser = {
    id: 'usr_demo_meera',
    full_name: 'Meera Nair',
    email: 'meera@civicfix.demo',
    phone: '+91 98450 33112',
    password_hash: hashMockPassword('CivicFix@2026'),
    role: 'citizen',
    default_anonymous: false,
    email_notifications: true,
    created_at: hoursFromNow(-180),
  };

  const complaints = [
    {
      id: 'cmp_1001',
      reference_code: 'CFX-2026-1001',
      title: 'Deep pothole near Trinity Metro bus stop',
      description:
        'A wide, water-filled pothole right beside the curb forces two-wheelers to swerve into the fast lane during morning peak hours.',
      category: 'pothole',
      status: 'resolved',
      is_anonymous: true,
      reporter_display: 'Anonymous Citizen',
      owner_id: demoUser.id,
      location: {
        latitude: 12.9729,
        longitude: 77.6171,
        address: 'MG Road, near Trinity Metro Exit 2, Bengaluru',
        landmark: 'BMTC Bus Stop #14',
        area_label: 'MG Road, Bengaluru',
      },
      images: [
        {
          id: 'demo_img_pothole_before',
          url: '/demo/pothole_before.jpg',
          filename: 'pothole_before.jpg',
          uploaded_at: hoursFromNow(-110),
        },
      ],
      ai_analysis: {
        detected_category: 'pothole',
        category_confidence: 0.94,
        severity: 'high',
        severity_reason: 'Wide asphalt cavity on an active commuter lane with standing rainwater.',
        priority_score: 84,
        priority_breakdown: {
          severity_score: 38,
          safety_impact_score: 28,
          urgency_score: 18,
        },
        recommended_department_id: 'roads',
        summary: 'Deep pothole beside Trinity Metro bus stop causing two-wheelers to swerve in peak traffic.',
        model_version: 'civicfix-v1.0',
      },
      department: DEPARTMENTS.roads,
      sla_deadline: hoursFromNow(-62),
      is_escalated: false,
      escalation_level: 0,
      escalation_reason: null,
      resolution_proof: {
        before_image_url: '/demo/pothole_before.jpg',
        after_image_url: '/demo/pothole_after.jpg',
        note: 'Damaged cavity excavated, compacted with wet-mix macadam, and sealed flush with hot asphalt.',
        resolved_by_department: DEPARTMENTS.roads.name,
        resolved_at: hoursFromNow(-28),
      },
      timeline: [
        {
          id: 'evt_1001_1',
          action: 'COMPLAINT_SUBMITTED',
          label: 'Complaint submitted',
          detail: 'Reported with 1 photo and verified GPS pin.',
          actor_role: 'citizen',
          actor_label: 'Citizen',
          timestamp: hoursFromNow(-110),
        },
        {
          id: 'evt_1001_2',
          action: 'AI_ANALYZED',
          label: 'AI analysis completed',
          detail: 'Classified as Pothole (94% confidence) · High severity · Priority 84/100.',
          actor_role: 'system',
          actor_label: 'CivicFix AI',
          timestamp: hoursFromNow(-109.8),
        },
        {
          id: 'evt_1001_3',
          action: 'DEPARTMENT_ASSIGNED',
          label: 'Assigned to Roads & Infrastructure Dept.',
          detail: 'SLA deadline set to 48 hours from assignment.',
          actor_role: 'admin',
          actor_label: 'Municipal Admin',
          timestamp: hoursFromNow(-106),
        },
        {
          id: 'evt_1001_4',
          action: 'IN_PROGRESS',
          label: 'Field crew dispatched',
          detail: 'Cold-mix clearing and patch crew scheduled on MG Road corridor.',
          actor_role: 'official',
          actor_label: 'Zone Engineer',
          timestamp: hoursFromNow(-54),
        },
        {
          id: 'evt_1001_5',
          action: 'RESOLVED',
          label: 'Resolved with proof uploaded',
          detail: 'Before-and-after verification photos attached by Roads & Infrastructure Dept.',
          actor_role: 'official',
          actor_label: 'Zone Engineer',
          timestamp: hoursFromNow(-28),
        },
      ],
      created_at: hoursFromNow(-110),
      updated_at: hoursFromNow(-28),
    },
    {
      id: 'cmp_1002',
      reference_code: 'CFX-2026-1002',
      title: 'Overflowing garbage bins beside Indiranagar corner',
      description:
        'Waste bins have not been cleared for three days. Plastic bags and food waste are spilling onto the walking path with foul odour.',
      category: 'garbage',
      status: 'in_progress',
      is_anonymous: false,
      reporter_display: 'Aarav Sharma',
      owner_id: demoUser.id,
      location: {
        latitude: 12.9784,
        longitude: 77.6408,
        address: '100 Feet Road, 12th Main Corner, Indiranagar',
        landmark: 'Opposite Corner Bakery',
        area_label: '100 Feet Road, Indiranagar',
      },
      images: [
        {
          id: 'demo_img_garbage',
          url: '/demo/garbage_overflow.jpg',
          filename: 'garbage_overflow.jpg',
          uploaded_at: hoursFromNow(-64),
        },
      ],
      ai_analysis: {
        detected_category: 'garbage',
        category_confidence: 0.92,
        severity: 'high',
        severity_reason: 'Public sanitation hazard obstructing pedestrian sidewalk.',
        priority_score: 76,
        priority_breakdown: {
          severity_score: 34,
          safety_impact_score: 24,
          urgency_score: 18,
        },
        recommended_department_id: 'sanitation',
        summary: 'Overflowing municipal bins spilling waste onto Indiranagar footpath after missed collections.',
        model_version: 'civicfix-v1.0',
      },
      department: DEPARTMENTS.sanitation,
      sla_deadline: hoursFromNow(-14),
      is_escalated: true,
      escalation_level: 1,
      escalation_reason: 'SLA deadline exceeded by 14 hours without resolution proof. Auto-escalated to Zonal Officer.',
      resolution_proof: null,
      timeline: [
        {
          id: 'evt_1002_1',
          action: 'COMPLAINT_SUBMITTED',
          label: 'Complaint submitted',
          detail: 'Reported with 1 photo.',
          actor_role: 'citizen',
          actor_label: 'Citizen',
          timestamp: hoursFromNow(-64),
        },
        {
          id: 'evt_1002_2',
          action: 'DEPARTMENT_ASSIGNED',
          label: 'Assigned to Solid Waste & Sanitation Dept.',
          detail: 'Priority 76/100 · High severity.',
          actor_role: 'admin',
          actor_label: 'Municipal Admin',
          timestamp: hoursFromNow(-61),
        },
        {
          id: 'evt_1002_3',
          action: 'IN_PROGRESS',
          label: 'Marked in progress',
          detail: 'Compactor vehicle assigned for evening route.',
          actor_role: 'official',
          actor_label: 'Sanitation Supervisor',
          timestamp: hoursFromNow(-36),
        },
        {
          id: 'evt_1002_4',
          action: 'ESCALATED',
          label: 'Auto-escalated (Level 1)',
          detail: 'Exceeded 48h SLA target without closure proof; notified Zonal Commissioner.',
          actor_role: 'system',
          actor_label: 'Escalation Engine',
          timestamp: hoursFromNow(-14),
        },
      ],
      created_at: hoursFromNow(-64),
      updated_at: hoursFromNow(-14),
    },
    {
      id: 'cmp_1003',
      reference_code: 'CFX-2026-1003',
      title: 'Broken streetlight pole along park walkway',
      description:
        'Fixture head is cracked and bent downward leaving a 150-metre stretch completely dark after 6:30 PM. Pedestrians and cyclists feel unsafe.',
      category: 'streetlight',
      status: 'assigned',
      is_anonymous: true,
      reporter_display: 'Anonymous Citizen',
      owner_id: demoUser.id,
      location: {
        latitude: 12.9762,
        longitude: 77.5929,
        address: 'Kasturba Road, Cubbon Park Gate 3',
        landmark: 'North Pedestrian Entry',
        area_label: 'Kasturba Road, Bengaluru',
      },
      images: [
        {
          id: 'demo_img_light',
          url: '/demo/broken_streetlight.jpg',
          filename: 'broken_streetlight.jpg',
          uploaded_at: hoursFromNow(-18),
        },
      ],
      ai_analysis: {
        detected_category: 'streetlight',
        category_confidence: 0.89,
        severity: 'medium',
        severity_reason: 'Reduced nighttime visibility along an active pedestrian walkway.',
        priority_score: 65,
        priority_breakdown: {
          severity_score: 28,
          safety_impact_score: 23,
          urgency_score: 14,
        },
        recommended_department_id: 'electrical',
        summary: 'Damaged streetlight fixture creating a dark stretch near Cubbon Park Gate 3 after dusk.',
        model_version: 'civicfix-v1.0',
      },
      department: DEPARTMENTS.electrical,
      sla_deadline: hoursFromNow(30),
      is_escalated: false,
      escalation_level: 0,
      escalation_reason: null,
      resolution_proof: null,
      timeline: [
        {
          id: 'evt_1003_1',
          action: 'COMPLAINT_SUBMITTED',
          label: 'Complaint submitted',
          detail: 'Reported with 1 photo.',
          actor_role: 'citizen',
          actor_label: 'Citizen',
          timestamp: hoursFromNow(-18),
        },
        {
          id: 'evt_1003_2',
          action: 'DEPARTMENT_ASSIGNED',
          label: 'Assigned to Street Lighting & Electrical Dept.',
          detail: 'Ticket queued for bucket-truck inspection.',
          actor_role: 'admin',
          actor_label: 'Municipal Admin',
          timestamp: hoursFromNow(-12),
        },
      ],
      created_at: hoursFromNow(-18),
      updated_at: hoursFromNow(-12),
    },
    {
      id: 'cmp_1004',
      reference_code: 'CFX-2026-1004',
      title: 'Blocked stormwater drain flooding service road',
      description:
        'Drain grating near the junction is completely choked with silt and plastic debris, causing stagnant knee-deep water after light showers.',
      category: 'drainage',
      status: 'under_review',
      is_anonymous: false,
      reporter_display: 'Meera Nair',
      owner_id: otherUser.id,
      location: {
        latitude: 12.9352,
        longitude: 77.6245,
        address: '80 Feet Road, Koramangala 4th Block',
        landmark: 'Near Sony World Signal',
        area_label: 'Koramangala 4th Block',
      },
      images: [],
      ai_analysis: {
        detected_category: 'drainage',
        category_confidence: 0.9,
        severity: 'high',
        severity_reason: 'Drainage blockage causing active road waterlogging.',
        priority_score: 79,
        priority_breakdown: {
          severity_score: 36,
          safety_impact_score: 25,
          urgency_score: 18,
        },
        recommended_department_id: 'drainage',
        summary: 'Choked stormwater drain causing persistent waterlogging near Sony World junction.',
        model_version: 'civicfix-v1.0',
      },
      department: DEPARTMENTS.drainage,
      sla_deadline: hoursFromNow(36),
      is_escalated: false,
      escalation_level: 0,
      escalation_reason: null,
      resolution_proof: null,
      timeline: [
        {
          id: 'evt_1004_1',
          action: 'COMPLAINT_SUBMITTED',
          label: 'Complaint submitted',
          detail: 'Submitted via CivicFix web portal.',
          actor_role: 'citizen',
          actor_label: 'Citizen',
          timestamp: hoursFromNow(-12),
        },
        {
          id: 'evt_1004_2',
          action: 'UNDER_REVIEW',
          label: 'Under municipal review',
          detail: 'Awaiting ward engineer verification.',
          actor_role: 'admin',
          actor_label: 'Municipal Admin',
          timestamp: hoursFromNow(-9),
        },
      ],
      created_at: hoursFromNow(-12),
      updated_at: hoursFromNow(-9),
    },
    {
      id: 'cmp_1005',
      reference_code: 'CFX-2026-1005',
      title: 'Cracked asphalt and loose gravel on curve',
      description:
        'A 10-metre section of the outer road edge has broken apart leaving loose gravel right at a sharp turn used by school buses.',
      category: 'damaged_road',
      status: 'submitted',
      is_anonymous: true,
      reporter_display: 'Anonymous Citizen',
      owner_id: otherUser.id,
      location: {
        latitude: 12.9612,
        longitude: 77.5754,
        address: 'KR Road, near Basavanagudi Circle',
        landmark: 'Opposite South End Bakery',
        area_label: 'Basavanagudi, Bengaluru',
      },
      images: [],
      ai_analysis: {
        detected_category: 'damaged_road',
        category_confidence: 0.87,
        severity: 'critical',
        severity_reason: 'Loose road surface on a turning zone used by school transport.',
        priority_score: 91,
        priority_breakdown: {
          severity_score: 43,
          safety_impact_score: 29,
          urgency_score: 19,
        },
        recommended_department_id: 'roads',
        summary: 'Damaged road edge with loose gravel on a curve near a school bus route.',
        model_version: 'civicfix-v1.0',
      },
      department: DEPARTMENTS.roads,
      sla_deadline: hoursFromNow(18),
      is_escalated: false,
      escalation_level: 0,
      escalation_reason: null,
      resolution_proof: null,
      timeline: [
        {
          id: 'evt_1005_1',
          action: 'COMPLAINT_SUBMITTED',
          label: 'Complaint submitted',
          detail: 'Queued for municipal review.',
          actor_role: 'citizen',
          actor_label: 'Citizen',
          timestamp: hoursFromNow(-4),
        },
      ],
      created_at: hoursFromNow(-4),
      updated_at: hoursFromNow(-4),
    },
  ];

  return { users: [demoUser, otherUser], complaints };
}

function ensureSeeded() {
  if (!localStorage.getItem(USERS_KEY) || !localStorage.getItem(COMPLAINTS_KEY)) {
    const seed = createSeedState();
    localStorage.setItem(USERS_KEY, JSON.stringify(seed.users));
    localStorage.setItem(COMPLAINTS_KEY, JSON.stringify(seed.complaints));
  }
}

function readUsers() {
  ensureSeeded();
  return JSON.parse(localStorage.getItem(USERS_KEY) || '[]');
}

function writeUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function readComplaints() {
  ensureSeeded();
  return JSON.parse(localStorage.getItem(COMPLAINTS_KEY) || '[]');
}

function writeComplaints(complaints) {
  localStorage.setItem(COMPLAINTS_KEY, JSON.stringify(complaints));
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return safe;
}

function getCurrentUserOrThrow() {
  const token = getStoredToken();
  const userId = localStorage.getItem(SESSION_USER_KEY);
  if (!token || !userId) {
    throw new ApiError('Please sign in to continue.', 401, 'UNAUTHORIZED');
  }
  const user = readUsers().find((u) => u.id === userId);
  if (!user) {
    clearStoredToken();
    localStorage.removeItem(SESSION_USER_KEY);
    throw new ApiError('Session expired. Please sign in again.', 401, 'UNAUTHORIZED');
  }
  return user;
}

async function resolveImageUrl(img) {
  if (!img) return img;
  if (img.url && !img.url.startsWith('idb://')) return img;
  const rec = await getImageRecord(img.id);
  return {
    ...img,
    url: rec ? rec.dataUrl : '',
  };
}

async function hydrateComplaint(complaint, viewerId) {
  const images = await Promise.all((complaint.images || []).map(resolveImageUrl));
  const isOwner = Boolean(viewerId && complaint.owner_id === viewerId);

  const base = {
    ...complaint,
    images,
    is_owner: isOwner,
    reporter_display: complaint.is_anonymous ? 'Anonymous Citizen' : complaint.reporter_display,
  };

  if (!isOwner) {
    // Privacy protection: strip owner ID and exact landmark details for non-owners
    delete base.owner_id;
  }

  return base;
}

export const mockApi = {
  async register({ full_name, email, phone, password }) {
    await delay(300);
    const normalizedEmail = String(email).trim().toLowerCase();
    const users = readUsers();
    if (users.some((u) => u.email === normalizedEmail)) {
      throw new ApiError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const user = {
      id: randomId('usr'),
      full_name: full_name.trim(),
      email: normalizedEmail,
      phone: phone?.trim() || '',
      password_hash: hashMockPassword(password),
      role: 'citizen',
      default_anonymous: true,
      email_notifications: true,
      created_at: new Date().toISOString(),
    };
    users.push(user);
    writeUsers(users);

    const token = makeMockToken(user.id);
    setStoredToken(token, 7200);
    localStorage.setItem(SESSION_USER_KEY, user.id);

    return {
      access_token: token,
      token_type: 'bearer',
      expires_in: 7200,
      user: sanitizeUser(user),
    };
  },

  async login({ email, password }) {
    await delay(280);
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = readUsers().find((u) => u.email === normalizedEmail);
    if (!user || user.password_hash !== hashMockPassword(password)) {
      throw new ApiError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    const token = makeMockToken(user.id);
    setStoredToken(token, 7200);
    localStorage.setItem(SESSION_USER_KEY, user.id);

    return {
      access_token: token,
      token_type: 'bearer',
      expires_in: 7200,
      user: sanitizeUser(user),
    };
  },

  async logout() {
    clearStoredToken();
    localStorage.removeItem(SESSION_USER_KEY);
  },

  async getMe() {
    await delay(100);
    const user = getCurrentUserOrThrow();
    return sanitizeUser(user);
  },

  async updatePreferences(patch) {
    await delay(180);
    const current = getCurrentUserOrThrow();
    const users = readUsers();
    const idx = users.findIndex((u) => u.id === current.id);
    users[idx] = {
      ...users[idx],
      default_anonymous:
        typeof patch.default_anonymous === 'boolean' ? patch.default_anonymous : users[idx].default_anonymous,
      email_notifications:
        typeof patch.email_notifications === 'boolean' ? patch.email_notifications : users[idx].email_notifications,
    };
    writeUsers(users);
    return sanitizeUser(users[idx]);
  },

  async uploadImages(files) {
    getCurrentUserOrThrow();
    await delay(260);
    const uploaded = [];
    for (const file of files) {
      const err = validateImageFile(file);
      if (err) throw new ApiError(err, 400, 'INVALID_FILE');
      const id = randomId('img');
      const dataUrl = await fileToDataUrl(file);
      try {
        await saveImageRecord({ id, dataUrl, filename: file.name, mime_type: file.type, size_bytes: file.size });
      } catch {
        throw new ApiError('Browser storage could not save the uploaded image.', 507, 'STORAGE_FULL');
      }
      uploaded.push({
        id,
        url: dataUrl,
        filename: file.name,
        mime_type: file.type,
        size_bytes: file.size,
      });
    }
    return { images: uploaded };
  },

  async analyzePreview(payload) {
    getCurrentUserOrThrow();
    await delay(350);
    return runLocalAiAnalysis(payload);
  },

  async createComplaint(payload) {
    const user = getCurrentUserOrThrow();
    await delay(380);

    const aiAnalysis = runLocalAiAnalysis({
      title: payload.title,
      description: payload.description,
      category_hint: payload.auto_detect_category ? null : payload.category,
    });

    const finalCategory = payload.auto_detect_category ? aiAnalysis.detected_category : payload.category || aiAnalysis.detected_category;
    const categoryMeta = CATEGORY_MAP[finalCategory] || CATEGORY_MAP.other;
    const department = DEPARTMENTS[aiAnalysis.recommended_department_id] || DEPARTMENTS[categoryMeta.departmentId] || DEPARTMENTS.general;
    const severityMeta = SEVERITY_MAP[aiAnalysis.severity] || SEVERITY_MAP.medium;

    const now = new Date().toISOString();
    const complaints = readComplaints();
    const seq = 1001 + complaints.length;

    const storedImages = (payload.image_ids || []).map((id) => ({
      id,
      url: `idb://${id}`,
      filename: payload.image_meta?.[id]?.filename || 'evidence.jpg',
      uploaded_at: now,
    }));

    const newComplaint = {
      id: randomId('cmp'),
      reference_code: `CFX-2026-${seq}`,
      title: payload.title.trim(),
      description: payload.description.trim(),
      category: finalCategory,
      status: 'submitted',
      is_anonymous: Boolean(payload.is_anonymous),
      reporter_display: payload.is_anonymous ? 'Anonymous Citizen' : user.full_name,
      owner_id: user.id,
      location: {
        latitude: Number(payload.latitude),
        longitude: Number(payload.longitude),
        address: payload.address.trim(),
        landmark: (payload.landmark || '').trim(),
        area_label: getAreaLabel(payload.address),
      },
      images: storedImages,
      ai_analysis: aiAnalysis,
      department,
      sla_deadline: hoursFromNow(severityMeta.slaHours),
      is_escalated: false,
      escalation_level: 0,
      escalation_reason: null,
      resolution_proof: null,
      timeline: [
        {
          id: randomId('evt'),
          action: 'COMPLAINT_SUBMITTED',
          label: 'Complaint submitted',
          detail: storedImages.length
            ? `Submitted with ${storedImages.length} photo${storedImages.length > 1 ? 's' : ''} and location pin.`
            : 'Submitted with location pin.',
          actor_role: 'citizen',
          actor_label: 'Citizen',
          timestamp: now,
        },
        {
          id: randomId('evt'),
          action: 'AI_ANALYZED',
          label: 'AI analysis completed',
          detail: `Classified as ${categoryMeta.label} (${Math.round(aiAnalysis.category_confidence * 100)}% confidence) · ${severityMeta.label} severity · Priority ${aiAnalysis.priority_score}/100.`,
          actor_role: 'system',
          actor_label: 'CivicFix AI',
          timestamp: new Date(Date.now() + 1000).toISOString(),
        },
        {
          id: randomId('evt'),
          action: 'ROUTING_RECOMMENDED',
          label: `Recommended: ${department.name}`,
          detail: `Target SLA set to ${severityMeta.slaHours}h based on ${severityMeta.label.toLowerCase()} severity.`,
          actor_role: 'system',
          actor_label: 'Auto-Router',
          timestamp: new Date(Date.now() + 2000).toISOString(),
        },
      ],
      created_at: now,
      updated_at: now,
    };

    complaints.unshift(newComplaint);
    writeComplaints(complaints);
    return hydrateComplaint(newComplaint, user.id);
  },

  async getMyComplaints(filters = {}) {
    const user = getCurrentUserOrThrow();
    await delay(180);
    const allMine = readComplaints().filter((c) => c.owner_id === user.id);

    const summary = {
      total: allMine.length,
      active: allMine.filter((c) => c.status !== 'resolved').length,
      in_progress: allMine.filter((c) => c.status === 'in_progress' || c.status === 'assigned').length,
      resolved: allMine.filter((c) => c.status === 'resolved').length,
      escalated: allMine.filter((c) => c.is_escalated && c.status !== 'resolved').length,
    };

    let list = [...allMine];
    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'escalated') {
        list = list.filter((c) => c.is_escalated && c.status !== 'resolved');
      } else {
        list = list.filter((c) => c.status === filters.status);
      }
    }
    if (filters.category && filters.category !== 'all') {
      list = list.filter((c) => c.category === filters.category);
    }
    if (filters.severity && filters.severity !== 'all') {
      list = list.filter((c) => c.ai_analysis?.severity === filters.severity);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase();
      list = list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.reference_code.toLowerCase().includes(q) ||
          c.location.address.toLowerCase().includes(q)
      );
    }

    const sort = filters.sort || 'newest';
    if (sort === 'priority_desc') {
      list.sort((a, b) => (b.ai_analysis?.priority_score || 0) - (a.ai_analysis?.priority_score || 0));
    } else if (sort === 'sla_asc') {
      list.sort((a, b) => new Date(a.sla_deadline) - new Date(b.sla_deadline));
    } else {
      list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    const hydrated = await Promise.all(list.map((c) => hydrateComplaint(c, user.id)));
    return { items: hydrated, total: hydrated.length, summary };
  },

  async getComplaintById(id) {
    await delay(160);
    const token = getStoredToken();
    const viewerId = token ? localStorage.getItem(SESSION_USER_KEY) : null;
    const complaint = readComplaints().find((c) => c.id === id);
    if (!complaint) {
      throw new ApiError('Complaint not found.', 404, 'NOT_FOUND');
    }
    return hydrateComplaint(complaint, viewerId);
  },

  async updateComplaint(id, patch) {
    const user = getCurrentUserOrThrow();
    await delay(220);
    const complaints = readComplaints();
    const idx = complaints.findIndex((c) => c.id === id);
    if (idx === -1) throw new ApiError('Complaint not found.', 404, 'NOT_FOUND');
    if (complaints[idx].owner_id !== user.id) {
      throw new ApiError('You can only edit your own complaints.', 403, 'FORBIDDEN');
    }
    if (complaints[idx].status !== 'submitted') {
      throw new ApiError('Only complaints in Submitted status can be edited.', 400, 'LOCKED_STATUS');
    }

    const updated = {
      ...complaints[idx],
      title: patch.title !== undefined ? patch.title.trim() : complaints[idx].title,
      description: patch.description !== undefined ? patch.description.trim() : complaints[idx].description,
      is_anonymous: patch.is_anonymous !== undefined ? Boolean(patch.is_anonymous) : complaints[idx].is_anonymous,
      reporter_display:
        (patch.is_anonymous !== undefined ? patch.is_anonymous : complaints[idx].is_anonymous)
          ? 'Anonymous Citizen'
          : user.full_name,
      location: {
        ...complaints[idx].location,
        landmark: patch.landmark !== undefined ? patch.landmark.trim() : complaints[idx].location.landmark,
      },
      updated_at: new Date().toISOString(),
    };
    updated.timeline = [
      ...updated.timeline,
      {
        id: randomId('evt'),
        action: 'COMPLAINT_UPDATED',
        label: 'Complaint details updated',
        detail: 'Updated by reporting citizen before municipal review.',
        actor_role: 'citizen',
        actor_label: 'Citizen',
        timestamp: updated.updated_at,
      },
    ];
    complaints[idx] = updated;
    writeComplaints(complaints);
    return hydrateComplaint(updated, user.id);
  },

  async deleteComplaint(id) {
    const user = getCurrentUserOrThrow();
    await delay(220);
    const complaints = readComplaints();
    const target = complaints.find((c) => c.id === id);
    if (!target) throw new ApiError('Complaint not found.', 404, 'NOT_FOUND');
    if (target.owner_id !== user.id) {
      throw new ApiError('You can only withdraw your own complaints.', 403, 'FORBIDDEN');
    }
    if (target.status !== 'submitted') {
      throw new ApiError('Complaints already under review cannot be withdrawn.', 400, 'LOCKED_STATUS');
    }
    writeComplaints(complaints.filter((c) => c.id !== id));
    return null;
  },

  async addCitizenNote(id, message) {
    const user = getCurrentUserOrThrow();
    await delay(220);
    const trimmed = String(message || '').trim();
    if (!trimmed) throw new ApiError('Note message cannot be empty.', 400, 'EMPTY_NOTE');

    const complaints = readComplaints();
    const idx = complaints.findIndex((c) => c.id === id);
    if (idx === -1) throw new ApiError('Complaint not found.', 404, 'NOT_FOUND');
    if (complaints[idx].owner_id !== user.id) {
      throw new ApiError('Only the reporting citizen can add a follow-up note.', 403, 'FORBIDDEN');
    }

    const now = new Date().toISOString();
    complaints[idx] = {
      ...complaints[idx],
      updated_at: now,
      timeline: [
        ...complaints[idx].timeline,
        {
          id: randomId('evt'),
          action: 'CITIZEN_NOTE',
          label: 'Follow-up note from citizen',
          detail: trimmed,
          actor_role: 'citizen',
          actor_label: 'Citizen',
          timestamp: now,
        },
      ],
    };
    writeComplaints(complaints);
    return hydrateComplaint(complaints[idx], user.id);
  },

  async getMapIssues(filters = {}) {
    await delay(180);
    const token = getStoredToken();
    const viewerId = token ? localStorage.getItem(SESSION_USER_KEY) : null;
    let list = readComplaints();

    if (filters.mine_only) {
      if (!viewerId) return { items: [] };
      list = list.filter((c) => c.owner_id === viewerId);
    }
    if (filters.category && filters.category !== 'all') {
      list = list.filter((c) => c.category === filters.category);
    }
    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'escalated') {
        list = list.filter((c) => c.is_escalated && c.status !== 'resolved');
      } else {
        list = list.filter((c) => c.status === filters.status);
      }
    }
    if (filters.severity && filters.severity !== 'all') {
      list = list.filter((c) => c.ai_analysis?.severity === filters.severity);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase();
      list = list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.location.area_label.toLowerCase().includes(q) ||
          c.reference_code.toLowerCase().includes(q)
      );
    }

    const items = await Promise.all(
      list.map(async (c) => {
        const firstImg = c.images?.[0] ? await resolveImageUrl(c.images[0]) : null;
        return {
          id: c.id,
          reference_code: c.reference_code,
          title: c.title,
          category: c.category,
          status: c.status,
          severity: c.ai_analysis?.severity || 'medium',
          priority_score: c.ai_analysis?.priority_score || 50,
          is_escalated: Boolean(c.is_escalated && c.status !== 'resolved'),
          latitude: c.location.latitude,
          longitude: c.location.longitude,
          area_label: c.location.area_label,
          reporter_display: c.is_anonymous ? 'Anonymous Citizen' : c.reporter_display,
          summary: c.ai_analysis?.summary || c.description,
          thumbnail_url: firstImg?.url || null,
          department_name: c.department?.name || DEPARTMENTS.general.name,
          sla_deadline: c.sla_deadline,
          created_at: c.created_at,
          has_resolution_proof: Boolean(c.resolution_proof),
          is_owner: Boolean(viewerId && c.owner_id === viewerId),
        };
      })
    );

    return { items };
  },
};
