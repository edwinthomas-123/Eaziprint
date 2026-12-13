export interface ResumeProfile {
  id: string;
  network: string; // 'LinkedIn' | 'GitHub' | 'Twitter' | 'Portfolio' | 'Other'
  username: string;
  url: string;
}

export interface ResumeBasics {
  name: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  website: string;
  picture: {
    url: string;
    size: number;
    shape: 'circle' | 'square' | 'rounded';
    visible: boolean;
  };
  profiles: ResumeProfile[];
}

export interface ResumeExperienceItem {
  id: string;
  company: string;
  position: string;
  location: string;
  date: string;
  description: string;
  url?: string;
}

export interface ResumeEducationItem {
  id: string;
  institution: string;
  studyType: string; // Degree e.g. B.Tech / B.S.
  area: string;      // Major / Field e.g. Computer Science
  score: string;     // GPA / Percentage
  date: string;
  summary?: string;
}

export interface ResumeSkillItem {
  id: string;
  name: string;
  level: number; // 1 to 5
  keywords: string[];
}

export interface ResumeProjectItem {
  id: string;
  name: string;
  description: string;
  date: string;
  keywords: string[];
  url?: string;
}

export interface ResumeCertificationItem {
  id: string;
  name: string;
  issuer: string;
  date: string;
  url?: string;
}

export interface ResumeLanguageItem {
  id: string;
  name: string;
  fluency: 'Native' | 'Fluent' | 'Professional' | 'Intermediate' | 'Basic';
}

export interface ResumeAwardItem {
  id: string;
  title: string;
  awarder: string;
  date: string;
  summary: string;
}

export interface ResumeSections {
  summary: { visible: boolean; title: string; content: string };
  experience: { visible: boolean; title: string; items: ResumeExperienceItem[] };
  education: { visible: boolean; title: string; items: ResumeEducationItem[] };
  skills: { visible: boolean; title: string; items: ResumeSkillItem[] };
  projects: { visible: boolean; title: string; items: ResumeProjectItem[] };
  certifications: { visible: boolean; title: string; items: ResumeCertificationItem[] };
  languages: { visible: boolean; title: string; items: ResumeLanguageItem[] };
  awards: { visible: boolean; title: string; items: ResumeAwardItem[] };
}

export type ResumeTemplateId =
  | 'kakuna'
  | 'glalie'
  | 'onyx'
  | 'pikachu'
  | 'gengar'
  | 'castform'
  | 'leafish'
  | 'azumarill';

export interface ResumeMetadata {
  template: ResumeTemplateId;
  theme: {
    primary: string;
    text: string;
    background: string;
  };
  typography: {
    font: 'inter' | 'outfit' | 'merriweather' | 'jetbrains' | 'poppins';
    size: 'compact' | 'normal' | 'spacious';
  };
  page: {
    format: 'a4';
    margin: 'compact' | 'normal' | 'relaxed';
  };
}

export interface ResumeData {
  basics: ResumeBasics;
  sections: ResumeSections;
  metadata: ResumeMetadata;
}

export const RESUME_TEMPLATES: {
  id: ResumeTemplateId;
  name: string;
  tagline: string;
  columns: '1-column' | '2-column' | 'sidebar';
  style: string;
  atsScore: string;
}[] = [
  {
    id: 'kakuna',
    name: 'Kakuna',
    tagline: 'Modern 2-Column with Accent Badges',
    columns: '2-column',
    style: 'Clean contrast, side contact badges & technical skills',
    atsScore: '98% ATS Ready'
  },
  {
    id: 'glalie',
    name: 'Glalie',
    tagline: 'Single-Column Minimalist Executive',
    columns: '1-column',
    style: 'Crisp horizontal hairline dividers, elegant typography',
    atsScore: '100% ATS Ready'
  },
  {
    id: 'onyx',
    name: 'Onyx',
    tagline: 'Executive Dark Sidebar Contrast',
    columns: 'sidebar',
    style: 'Deep charcoal sidebar with brilliant white body',
    atsScore: '95% ATS Ready'
  },
  {
    id: 'pikachu',
    name: 'Pikachu',
    tagline: 'Contemporary Tech with Left Border Accent',
    columns: '2-column',
    style: 'Vibrant card accents, tag pills & bullet indicators',
    atsScore: '97% ATS Ready'
  },
  {
    id: 'gengar',
    name: 'Gengar',
    tagline: 'Creative Split Header & Bold Typography',
    columns: '2-column',
    style: 'Prominent headline, sleek category borders & dot markers',
    atsScore: '96% ATS Ready'
  },
  {
    id: 'castform',
    name: 'Castform',
    tagline: 'Traditional Academic & Legal Serif',
    columns: '1-column',
    style: 'Timeless Roman serif hierarchy, classic elegance',
    atsScore: '100% ATS Ready'
  },
  {
    id: 'leafish',
    name: 'Leafish',
    tagline: 'Emerald Timeline & Icon Header',
    columns: '2-column',
    style: 'Vertical timeline progress dots & clean contact bars',
    atsScore: '97% ATS Ready'
  },
  {
    id: 'azumarill',
    name: 'Azumarill',
    tagline: 'Vibrant Hero Banner & Balanced Layout',
    columns: '2-column',
    style: 'Full-bleed colored header with balanced grid',
    atsScore: '96% ATS Ready'
  }
];

export const RESUME_COLORS = [
  { name: 'Reactive Indigo', value: '#4f46e5', preview: 'bg-indigo-600' },
  { name: 'Sky Tech', value: '#0284c7', preview: 'bg-sky-600' },
  { name: 'Emerald Forest', value: '#059669', preview: 'bg-emerald-600' },
  { name: 'Teal Modern', value: '#0d9488', preview: 'bg-teal-600' },
  { name: 'Royal Violet', value: '#7c3aed', preview: 'bg-purple-600' },
  { name: 'Rose Coral', value: '#e11d48', preview: 'bg-rose-600' },
  { name: 'Executive Amber', value: '#d97706', preview: 'bg-amber-600' },
  { name: 'Crimson Red', value: '#dc2626', preview: 'bg-red-600' },
  { name: 'Slate Charcoal', value: '#334155', preview: 'bg-slate-700' },
  { name: 'Midnight Noir', value: '#0f172a', preview: 'bg-slate-900' }
];

export const RESUME_FONTS = [
  { id: 'inter', name: 'Inter (Modern Sans)', class: 'font-sans' },
  { id: 'outfit', name: 'Outfit / Poppins (Clean Tech)', class: 'font-sans tracking-wide' },
  { id: 'merriweather', name: 'Merriweather (Classic Serif)', class: 'font-serif' },
  { id: 'jetbrains', name: 'JetBrains Mono (Developer)', class: 'font-mono' }
];

export const DEFAULT_RESUME_DATA: ResumeData = {
  basics: {
    name: 'Arjun Menon',
    headline: 'Senior Full Stack Software Engineer',
    email: 'arjun.menon@example.com',
    phone: '+91 98470 12345',
    location: 'Kochi, Kerala, India',
    website: 'https://arjunmenon.dev',
    picture: {
      url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=260&auto=format&fit=crop',
      size: 110,
      shape: 'rounded',
      visible: true
    },
    profiles: [
      { id: 'p1', network: 'LinkedIn', username: 'arjunmenon-dev', url: 'https://linkedin.com/in/arjunmenon-dev' },
      { id: 'p2', network: 'GitHub', username: 'arjun-menon', url: 'https://github.com/arjun-menon' },
      { id: 'p3', network: 'Portfolio', username: 'arjunmenon.dev', url: 'https://arjunmenon.dev' }
    ]
  },
  sections: {
    summary: {
      visible: true,
      title: 'Professional Summary',
      content:
        'Results-oriented Senior Software Engineer with 6+ years of experience architecting high-scale distributed systems and real-time React web applications. Proven track record of reducing latency by 45% and leading cross-functional engineering teams to ship enterprise SaaS products on AWS and GCP.'
    },
    experience: {
      visible: true,
      title: 'Work Experience',
      items: [
        {
          id: 'exp1',
          company: 'NeoTech Innovations',
          position: 'Lead Frontend & Full Stack Architect',
          location: 'Kochi & Bengaluru',
          date: '2022 - Present',
          description:
            '• Spearheaded redesign of core SaaS customer portal in React, Next.js, and TypeScript, improving Core Web Vitals score from 62 to 98.\n• Engineered real-time WebSocket state synchronization engine processing 85,000 requests/sec with 99.99% uptime.\n• Mentored a team of 8 engineers and introduced automated CI/CD pipelines reducing deployment cycle time from 3 hours to 12 minutes.',
          url: 'https://neotech.example.com'
        },
        {
          id: 'exp2',
          company: 'CloudSphere Solutions',
          position: 'Senior Software Engineer',
          location: 'Thiruvananthapuram, Kerala',
          date: '2019 - 2022',
          description:
            '• Developed cloud-native microservices using Node.js, Express, Docker, and PostgreSQL on AWS ECS.\n• Built end-to-end payment gateway integrations handling over ₹4.5 Crore monthly transactions with automated reconciliation.\n• Optimized database indexes and caching layers, cutting 95th-percentile API response time by 52%.',
          url: 'https://cloudsphere.example.com'
        }
      ]
    },
    education: {
      visible: true,
      title: 'Education',
      items: [
        {
          id: 'edu1',
          institution: 'National Institute of Technology (NIT) Calicut',
          studyType: 'Bachelor of Technology (B.Tech)',
          area: 'Computer Science and Engineering',
          score: '8.8 / 10.0 CGPA',
          date: '2015 - 2019',
          summary: 'Published research on distributed consensus algorithms. Technical Club Lead.'
        }
      ]
    },
    skills: {
      visible: true,
      title: 'Technical Skills',
      items: [
        { id: 's1', name: 'Frontend Architecture', level: 5, keywords: ['React 19', 'TypeScript', 'Next.js', 'Tailwind CSS', 'Redux', 'Vite'] },
        { id: 's2', name: 'Backend & APIs', level: 5, keywords: ['Node.js', 'Express', 'GraphQL', 'REST APIs', 'PostgreSQL', 'Redis'] },
        { id: 's3', name: 'Cloud & DevOps', level: 4, keywords: ['AWS', 'Docker', 'Kubernetes', 'CI/CD Pipelines', 'Terraform', 'Firebase'] },
        { id: 's4', name: 'System Design & Testing', level: 4, keywords: ['Microservices', 'Jest', 'Playwright', 'WebSockets', 'OAuth 2.0'] }
      ]
    },
    projects: {
      visible: true,
      title: 'Key Projects',
      items: [
        {
          id: 'proj1',
          name: 'HyperPulse Real-Time Telemetry Engine',
          description:
            'Open-source distributed dashboard tracking IoT metrics with WebGL canvas visualization and sub-millisecond event streaming.',
          date: '2023 - 2024',
          keywords: ['TypeScript', 'WebGL', 'WebSockets', 'Redis Streams'],
          url: 'https://github.com/arjun-menon/hyperpulse'
        },
        {
          id: 'proj2',
          name: 'OmniPay Secure Transaction Gateway',
          description:
            'Zero-trust PCI-DSS compliant checkout microservice featuring instant idempotency and multi-provider failover.',
          date: '2022',
          keywords: ['Node.js', 'PostgreSQL', 'Docker', 'HMAC Security'],
          url: 'https://github.com/arjun-menon/omnipay'
        }
      ]
    },
    certifications: {
      visible: true,
      title: 'Certifications',
      items: [
        { id: 'c1', name: 'AWS Certified Solutions Architect – Associate', issuer: 'Amazon Web Services', date: '2023', url: 'https://aws.amazon.com' },
        { id: 'c2', name: 'Google Cloud Professional Cloud Architect', issuer: 'Google Cloud', date: '2022', url: 'https://cloud.google.com' }
      ]
    },
    languages: {
      visible: true,
      title: 'Languages',
      items: [
        { id: 'l1', name: 'English', fluency: 'Fluent' },
        { id: 'l2', name: 'Malayalam', fluency: 'Native' },
        { id: 'l3', name: 'Hindi', fluency: 'Professional' }
      ]
    },
    awards: {
      visible: true,
      title: 'Honors & Awards',
      items: [
        {
          id: 'aw1',
          title: 'Innovator of the Year Award',
          awarder: 'NeoTech Innovations',
          date: '2023',
          summary: 'Awarded for pioneering the real-time event pipeline that saved $45,000 in monthly infrastructure costs.'
        }
      ]
    }
  },
  metadata: {
    template: 'kakuna',
    theme: {
      primary: '#4f46e5',
      text: '#0f172a',
      background: '#ffffff'
    },
    typography: {
      font: 'inter',
      size: 'normal'
    },
    page: {
      format: 'a4',
      margin: 'normal'
    }
  }
};

export const SAMPLE_PROFILES: { id: string; name: string; title: string; data: Partial<ResumeData> }[] = [
  {
    id: 'software-engineer',
    name: 'Arjun Menon',
    title: 'Senior Full Stack Software Engineer',
    data: DEFAULT_RESUME_DATA
  },
  {
    id: 'product-manager',
    name: 'Divya Nair',
    title: 'Senior Product Manager',
    data: {
      basics: {
        name: 'Divya Nair',
        headline: 'Senior Product Manager | Fintech & B2B SaaS',
        email: 'divya.nair@example.com',
        phone: '+91 94471 88990',
        location: 'Bengaluru & Kochi, India',
        website: 'https://divyanair.pm',
        picture: {
          url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?q=80&w=260&auto=format&fit=crop',
          size: 110,
          shape: 'circle',
          visible: true
        },
        profiles: [
          { id: 'p1', network: 'LinkedIn', username: 'divyanair-pm', url: 'https://linkedin.com' },
          { id: 'p2', network: 'Portfolio', username: 'divyanair.pm', url: 'https://divyanair.pm' }
        ]
      },
      sections: {
        ...DEFAULT_RESUME_DATA.sections,
        summary: {
          visible: true,
          title: 'Professional Summary',
          content:
            'Dynamic Senior Product Manager with 7+ years guiding product lifecycles from ideation to scale. Drove 3.4x ARR expansion in digital payments and reduced customer onboarding drop-off by 38% through data-driven UX experimentation.'
        },
        experience: {
          visible: true,
          title: 'Work Experience',
          items: [
            {
              id: 'exp1',
              company: 'PayFlow Technologies',
              position: 'Lead Product Manager - Core Payments',
              location: 'Bengaluru, India',
              date: '2021 - Present',
              description:
                '• Spearheaded UPI 2.0 AutoPay feature reaching 2.4M monthly active users within 6 months of rollout.\n• Defined quarterly roadmaps and led cross-functional squad of 14 engineers, designers, and data analysts.\n• Ran 45+ A/B conversion tests that boosted checkout completion rate by 19.4%.'
            },
            {
              id: 'exp2',
              company: 'GrowthForge Analytics',
              position: 'Product Manager',
              location: 'Kochi, Kerala',
              date: '2018 - 2021',
              description:
                '• Launched self-serve customer analytics suite generating ₹1.8 Crore in new subscription revenue.\n• Conducted 100+ user interviews to identify high-impact enterprise pain points.'
            }
          ]
        },
        skills: {
          visible: true,
          title: 'Core Competencies',
          items: [
            { id: 's1', name: 'Product Strategy & Discovery', level: 5, keywords: ['User Journey Mapping', 'A/B Testing', 'Roadmapping', 'PRD Authoring'] },
            { id: 's2', name: 'Data & Analytics', level: 5, keywords: ['Mixpanel', 'Amplitude', 'SQL', 'Tableau', 'Cohort Retention'] },
            { id: 's3', name: 'Agile & Execution', level: 4, keywords: ['Scrum', 'Jira', 'Cross-Functional Leadership', 'Sprint Planning'] }
          ]
        }
      }
    }
  },
  {
    id: 'uiux-designer',
    name: 'Rahul K. Varma',
    title: 'Lead UI/UX & Product Designer',
    data: {
      basics: {
        name: 'Rahul K. Varma',
        headline: 'Lead Product Designer & Design Systems Architect',
        email: 'rahul.varma@design.io',
        phone: '+91 97455 33221',
        location: 'Calicut, Kerala, India',
        website: 'https://rahulvarma.design',
        picture: {
          url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=260&auto=format&fit=crop',
          size: 110,
          shape: 'rounded',
          visible: true
        },
        profiles: [
          { id: 'p1', network: 'Portfolio', username: 'rahulvarma.design', url: 'https://rahulvarma.design' },
          { id: 'p2', network: 'LinkedIn', username: 'rahulvarmadesign', url: 'https://linkedin.com' }
        ]
      },
      sections: {
        ...DEFAULT_RESUME_DATA.sections,
        summary: {
          visible: true,
          title: 'About Me',
          content:
            'Passionate Product Designer creating accessible, human-centric digital experiences. 5+ years building scalable design systems, interactive prototypes, and award-winning mobile apps used by millions of users worldwide.'
        },
        skills: {
          visible: true,
          title: 'Design Skills',
          items: [
            { id: 's1', name: 'Design & Prototyping', level: 5, keywords: ['Figma', 'Framer', 'Design Systems', 'Micro-Interactions'] },
            { id: 's2', name: 'User Research', level: 4, keywords: ['Usability Testing', 'Card Sorting', 'Heuristic Evaluation', 'Personas'] },
            { id: 's3', name: 'Frontend Basics', level: 4, keywords: ['HTML5/CSS3', 'Tailwind CSS', 'Responsive Layouts'] }
          ]
        }
      }
    }
  },
  {
    id: 'fresh-graduate',
    name: 'Ananya S. Pillai',
    title: 'Graduate Software Developer',
    data: {
      basics: {
        name: 'Ananya S. Pillai',
        headline: 'Computer Science Graduate | Aspiring Cloud & Web Developer',
        email: 'ananya.pillai@outlook.com',
        phone: '+91 96331 44556',
        location: 'Thrissur, Kerala, India',
        website: 'https://ananya-pillai.dev',
        picture: {
          url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?q=80&w=260&auto=format&fit=crop',
          size: 110,
          shape: 'circle',
          visible: true
        },
        profiles: [
          { id: 'p1', network: 'GitHub', username: 'ananya-pillai', url: 'https://github.com' },
          { id: 'p2', network: 'LinkedIn', username: 'ananya-pillai', url: 'https://linkedin.com' }
        ]
      },
      sections: {
        ...DEFAULT_RESUME_DATA.sections,
        summary: {
          visible: true,
          title: 'Career Objective',
          content:
            'Enthusiastic and driven Computer Science graduate with hands-on project experience in React, Python, and cloud infrastructure. Seeking an entry-level software engineering role to contribute fresh perspectives and strong algorithmic foundations.'
        },
        education: {
          visible: true,
          title: 'Education',
          items: [
            {
              id: 'edu1',
              institution: 'Government Engineering College (GEC) Thrissur',
              studyType: 'B.Tech in Computer Science & Engineering',
              area: 'Software Engineering & AI',
              score: '9.1 / 10.0 CGPA (First Class with Distinction)',
              date: '2020 - 2024',
              summary: 'Best Final Year Capstone Project Award. Secretary of IEEE Student Branch.'
            }
          ]
        }
      }
    }
  }
];

export function calculateATSScore(resume: ResumeData): {
  score: number;
  checks: { title: string; passed: boolean; feedback: string }[];
} {
  const checks: { title: string; passed: boolean; feedback: string }[] = [];

  // Check 1: Full name and title
  const hasBasics = Boolean(resume.basics.name && resume.basics.headline);
  checks.push({
    title: 'Candidate Identity',
    passed: hasBasics,
    feedback: hasBasics ? 'Name and professional headline are clearly defined.' : 'Add your full name and job headline.'
  });

  // Check 2: Contact Details
  const hasContacts = Boolean(resume.basics.email && resume.basics.phone && resume.basics.location);
  checks.push({
    title: 'Contact Information',
    passed: hasContacts,
    feedback: hasContacts ? 'Email, phone, and city/country are present.' : 'Ensure email, phone number, and location are filled.'
  });

  // Check 3: Summary Length & Quality
  const summaryLength = resume.sections.summary?.content?.split(/\s+/).filter(Boolean).length || 0;
  const goodSummary = summaryLength >= 30;
  checks.push({
    title: 'Professional Summary Depth',
    passed: goodSummary,
    feedback: goodSummary
      ? `Strong summary (${summaryLength} words with good keyword density).`
      : 'Expand your summary to at least 30-50 words detailing your experience and core value.'
  });

  // Check 4: Work Experience Count & Action Verbs
  const expItems = resume.sections.experience?.items || [];
  const hasExperience = expItems.length >= 1 && expItems.some(e => e.description && e.description.length > 40);
  checks.push({
    title: 'Measurable Experience',
    passed: hasExperience,
    feedback: hasExperience
      ? `${expItems.length} position(s) with bullet points and achievements.`
      : 'Include at least 1-2 work experience entries with bullet points highlighting accomplishments.'
  });

  // Check 5: Skills Variety
  const skillCount = resume.sections.skills?.items?.length || 0;
  const goodSkills = skillCount >= 3;
  checks.push({
    title: 'Technical Competencies',
    passed: goodSkills,
    feedback: goodSkills
      ? `Good skill breadth (${skillCount} categories).`
      : 'Add at least 3-5 key skills or domains to match automated recruiter filters.'
  });

  // Check 6: Education
  const eduCount = resume.sections.education?.items?.length || 0;
  const hasEdu = eduCount >= 1;
  checks.push({
    title: 'Academic Credentials',
    passed: hasEdu,
    feedback: hasEdu ? 'Degree and institution recorded.' : 'Add your degree or highest education credentials.'
  });

  // Check 7: Web Profiles / Portfolio
  const hasProfiles = (resume.basics.profiles && resume.basics.profiles.length > 0) || Boolean(resume.basics.website);
  checks.push({
    title: 'Online Footprint (LinkedIn / GitHub)',
    passed: hasProfiles,
    feedback: hasProfiles
      ? 'LinkedIn, GitHub, or portfolio links available for recruiters.'
      : 'Add your LinkedIn or GitHub profile link.'
  });

  const passedCount = checks.filter(c => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);

  return { score, checks };
}
