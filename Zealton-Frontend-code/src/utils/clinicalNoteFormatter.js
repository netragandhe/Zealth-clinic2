/**
 * clinicalNoteFormatter.js
 * Structures raw/dictated clinical text into the selected clinical note template
 * and manages default template detection for clean note merging.
 */

export const DEFAULT_TEMPLATE_TEXTS = {
  'Default SOAP Template': `S: Patient presents for follow-up regarding chronic back pain, reporting moderate improvement.\n\nO: Physical exam reveals tenderness in the L5-S1 region.\n\nA: Chronic lower back pain, improving.\n\nP: Continue physical therapy, adjust medication, schedule 4-week follow-up.`,
  'Clinical Progress Notes': `Subject/Issues: Patient presents for session, reports positive engagement and progress in activities.\n\nObservations: Participates actively in therapeutic exercises. Demonstrates cooperative communication and focus.\n\nIntervention: Applied tailored clinical strategies and exercises to support developmental goals.\n\nPlan: Continue regular treatment schedule and monitor progress.`,
  'Initial Assessment': `Chief Complaint: Patient reports lower back soreness and stiffness.\nHistory of Present Illness: Discomfort started 3 weeks ago after lifting a heavy box.\nPhysical Exam: Active flexion limited to 60 degrees. Tenderness noted.\nAssessment & Plan: Stable lumbar strain. Recommend stretching exercises twice daily.`,
  'Discharge Summary': `Reason for Treatment: Lower back pain rehabilitation.\nSummary of Treatment: Completed 6 sessions of physiotherapy and core stability training.\nCondition at Discharge: Patient reports zero back pain and 100% recovery of flexion range.\nDischarge Plan: Discharge to home exercise plan. No follow-up scheduled.`,
  'History and Physical (H&P)': `History & Physical:\nSubjective: Patient reports general wellness, minor neck tightness.\nObjective Vitals: BP 120/80, Heart Rate 72 bpm.\nAssessment: Postural strain from desk work.\nPlan: Ergonomic advice and daily neck stretching.`,
  'Functional Capacity Assessment': `Functional Capacity Assessment:\nADLs: Independent in basic self-care, requires assistance for complex tasks.\nSensory Profile: Moderate sensitivity to auditory stimuli.\nMobility: Steady gait, minor balance fatigue.\nRecommendations: Sensory modifications at school/work, follow up in 3 months.`,
}

export function getDefaultTemplateText(template) {
  return DEFAULT_TEMPLATE_TEXTS[template] || ''
}

export function isDefaultTemplateText(text) {
  const normalized = (text || '').trim()
  if (!normalized) return true
  return Object.values(DEFAULT_TEMPLATE_TEXTS).some((tpl) => tpl.trim() === normalized)
}

export function mergeDictatedNote(currentText, dictatedContent) {
  const incoming = (dictatedContent || '').trim()
  if (!incoming) return currentText || ''
  if (isDefaultTemplateText(currentText)) {
    return incoming
  }
  return `${currentText.trimEnd()}\n\n${incoming}`
}

export function structureTextWithTemplate(rawText, template, activeSpecialty = 'Physiotherapy') {
  const text = (rawText || '').trim()
  if (!text) return ''

  if (template && (template.includes('SOAP') || template === 'Default SOAP Template')) {
    const sentences = text.split(/(?<=[.?!])\s+/).filter(Boolean)

    const subjective = []
    const objective = []
    const assessment = []
    const plan = []

    sentences.forEach((sentence) => {
      const lower = sentence.toLowerCase()
      if (
        lower.includes('plan') ||
        lower.includes('prescrib') ||
        lower.includes('recommend') ||
        lower.includes('exercise') ||
        lower.includes('follow') ||
        lower.includes('next week') ||
        lower.includes('home program') ||
        lower.includes('medication')
      ) {
        plan.push(sentence)
      } else if (
        lower.includes('assess') ||
        lower.includes('diagnos') ||
        lower.includes('strain') ||
        lower.includes('stress') ||
        lower.includes('spasm') ||
        lower.includes('syndrome') ||
        lower.includes('condition') ||
        lower.includes('improving')
      ) {
        assessment.push(sentence)
      } else if (
        lower.includes('exam') ||
        lower.includes('test') ||
        lower.includes('degree') ||
        lower.includes('flexion') ||
        lower.includes('extension') ||
        lower.includes('rom') ||
        lower.includes('palpation') ||
        lower.includes('tenderness') ||
        lower.includes('rate') ||
        lower.includes('vital') ||
        lower.includes('blood pressure') ||
        lower.includes('scale')
      ) {
        objective.push(sentence)
      } else {
        subjective.push(sentence)
      }
    })

    const sText = subjective.length ? subjective.join(' ') : text
    const oText = objective.length
      ? objective.join(' ')
      : 'Physical examination conducted. Functional range of motion and clinical parameters evaluated.'
    const aText = assessment.length
      ? assessment.join(' ')
      : `Clinical presentation consistent with ${activeSpecialty} findings.`
    const pText = plan.length
      ? plan.join(' ')
      : 'Continue therapeutic interventions and monitor response in follow-up session.'

    return `S: ${sText}\n\nO: ${oText}\n\nA: ${aText}\n\nP: ${pText}`
  }

  if (template === 'Initial Assessment' || template === 'Initial Assessment Template') {
    return `Chief Complaint & History:\n${text}\n\nPhysical Exam / Objective:\nClinical examination reveals functional movement restrictions consistent with reported symptoms.\n\nAssessment & Diagnostic Impression:\nPrimary presentation evaluated and cataloged for rehabilitation protocol.\n\nManagement Plan:\nPrescribed individualized therapeutic exercises and scheduled follow-up review.`
  }

  if (template === 'Discharge Summary' || template === 'Discharge Summary Template') {
    return `Reason for Treatment:\nRehabilitation and functional restoration.\n\nSummary of Treatment & Clinical Notes:\n${text}\n\nCondition at Discharge:\nPatient shows functional progression, decreased pain scale, and improved mobility.\n\nDischarge Plan:\nDischarged to self-managed home exercise regimen with open return as needed.`
  }

  if (template === 'History and Physical (H&P)') {
    return `History & Physical:\nSubjective: ${text}\nObjective Vitals: Clinical parameters and vitals reviewed.\nAssessment: Evaluated per clinical presentation.\nPlan: Continue targeted care plan and follow up as scheduled.`
  }

  if (template === 'Functional Capacity Assessment') {
    return `Functional Capacity Assessment:\nClinical Findings & Dictation: ${text}\n\nADLs & Functional Impact:\nEvaluated for daily living activities and mobility parameters.\n\nRecommendations:\nStructured therapeutic interventions and assistive guidance tailored to current functional benchmarks.`
  }

  return `Clinical Progress Note:\n${text}\n\nAssessment:\nClinical presentation observed and verified.\n\nPlan:\nContinue current therapeutic intervention protocol.`
}
