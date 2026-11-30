
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { db } from '../services/database';
import { Project, Student, Teacher, TeacherRole, Status, Format, ProjectTeacher, ProjectStudent, Program, ProjectFormatHistory } from '../types';
import { Modal } from '../components/Modal';
import { ConfirmationDialog } from '../components/ConfirmationDialog';
import { PlusIcon, EditIcon, TrashIcon, SearchIcon } from '../components/Icons';
import { useAuth } from '../contexts/AuthContext';
import { getTeacherGradingAccessForProject, isGradingRoleName } from '../utils/roles';

const ProjectForm: React.FC<{
    project: Partial<Project> | null;
    onSave: (projectData: Partial<Project>, assignments: Array<{teacherId: string, roleId: string}>, studentIds: string[], studentProgramsMap?: Record<string, string>) => Promise<void>;
    onClose: () => void;
    statuses: Status[];
    formats: Format[];
    programs: Program[];
    teachers: Teacher[];
    allStudents: Student[];
    roles: TeacherRole[];
    initialAssignments: ProjectTeacher[];
    initialStudentIds: string[];
    canEditDetails: boolean;
    gradeInfo: { canGrade: boolean, reviewerRole: string | null };
    existingProjects: Project[];
    allProjectTeachers: ProjectTeacher[];
    allProjectStudents: ProjectStudent[];
}> = ({ project, onSave, onClose, statuses, formats, programs, teachers, allStudents, roles, initialAssignments, initialStudentIds, canEditDetails, gradeInfo, existingProjects, allProjectTeachers, allProjectStudents }) => {
    const { user, isAdmin } = useAuth();
    const [formData, setFormData] = useState<Partial<Project>>({});
    const [assignments, setAssignments] = useState<Array<{teacherId: string, roleId: string, tempId: number}>>([]);
    const [assignedStudentIds, setAssignedStudentIds] = useState<string[]>([]);
    const [studentPrograms, setStudentPrograms] = useState<Record<string, string>>({});
    const [newAssignment, setNewAssignment] = useState({ teacherId: '', roleId: '' });
    const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
    const [selectedStudentProgramId, setSelectedStudentProgramId] = useState<string>('');
    const [isSaving, setIsSaving] = useState(false);

    const [historyEntries, setHistoryEntries] = useState<ProjectFormatHistory[]>([]);
    const [showAddHistory, setShowAddHistory] = useState(false);
    const [editingHistoryEntry, setEditingHistoryEntry] = useState<ProjectFormatHistory | null>(null);
    const [syncProjectStatus, setSyncProjectStatus] = useState(true);
    const [historyForm, setHistoryForm] = useState({
        formatId: formats[0]?.id || '',
        statusId: statuses[0]?.id || '',
        presentationDate: '',
        filesUrl: ''
    });

    useEffect(() => {
        if (project?.id) {
            db.getProjectFormatHistory(project.id).then(setHistoryEntries);
        } else {
            setHistoryEntries([]);
        }
    }, [project?.id]);

    const combinedHistory = useMemo(() => {
        const combined = [...historyEntries];
        if (project?.id && formData.formatId) {
            const hasCurrentInHistory = combined.some(h => h.formatId === formData.formatId);
            if (!hasCurrentInHistory) {
                combined.push({
                    id: 'current_active_temp',
                    projectId: project.id,
                    formatId: formData.formatId,
                    statusId: formData.statusId || '',
                    presentationDate: formData.presentationDate || '',
                    filesUrl: formData.filesUrl || '',
                    writtenGradeReviewer1: formData.writtenGradeReviewer1 ?? null,
                    presentationGradeReviewer1: formData.presentationGradeReviewer1 ?? null,
                    writtenGradeReviewer2: formData.writtenGradeReviewer2 ?? null,
                    presentationGradeReviewer2: formData.presentationGradeReviewer2 ?? null,
                    finalGrade: formData.finalGrade ?? null,
                    createdAt: new Date().toISOString()
                });
            }
        }
        // Ordenar por fecha cronológica para la línea de tiempo
        return combined.sort((a, b) => new Date(a.presentationDate).getTime() - new Date(b.presentationDate).getTime());
    }, [historyEntries, project?.id, formData.formatId, formData.statusId, formData.presentationDate, formData.filesUrl, formData.writtenGradeReviewer1, formData.presentationGradeReviewer1, formData.writtenGradeReviewer2, formData.presentationGradeReviewer2, formData.finalGrade]);

    useEffect(() => {
        if (formats.length > 0 && statuses.length > 0) {
            setHistoryForm(prev => ({
                ...prev,
                formatId: formats[0].id,
                statusId: statuses[0].id
            }));
        }
    }, [formats, statuses]);

    const handleSaveHistoryEntry = async () => {
        if (!historyForm.presentationDate) {
            alert("La fecha de radicación es obligatoria para el historial.");
            return;
        }
        if (!project?.id) {
            alert("Guarde primero el proyecto principal para asociar el historial.");
            return;
        }

        const targetId = editingHistoryEntry ? editingHistoryEntry.id : (Date.now().toString(36) + Math.random().toString(36).substring(2));

        const nowIso = new Date().toISOString();
        const entryToSave: ProjectFormatHistory = {
            id: targetId,
            projectId: project.id,
            formatId: historyForm.formatId,
            statusId: historyForm.statusId,
            presentationDate: historyForm.presentationDate,
            filesUrl: historyForm.filesUrl,
            writtenGradeReviewer1: editingHistoryEntry ? editingHistoryEntry.writtenGradeReviewer1 : null,
            presentationGradeReviewer1: editingHistoryEntry ? editingHistoryEntry.presentationGradeReviewer1 : null,
            writtenGradeReviewer2: editingHistoryEntry ? editingHistoryEntry.writtenGradeReviewer2 : null,
            presentationGradeReviewer2: editingHistoryEntry ? editingHistoryEntry.presentationGradeReviewer2 : null,
            finalGrade: editingHistoryEntry ? editingHistoryEntry.finalGrade : null,
            createdAt: nowIso
        };

        await db.saveProjectFormatHistoryEntry(entryToSave);
        await db.touchProjectUpdatedAt(project.id, nowIso);

        if (syncProjectStatus) {
            setFormData(prev => ({
                ...prev,
                statusId: historyForm.statusId,
                formatId: historyForm.formatId,
                presentationDate: historyForm.presentationDate,
                filesUrl: historyForm.filesUrl || prev.filesUrl
            }));
        }

        const updated = await db.getProjectFormatHistory(project.id);
        setHistoryEntries(updated);
        setShowAddHistory(false);
        setEditingHistoryEntry(null);
        setHistoryForm({
            formatId: formats[0]?.id || '',
            statusId: statuses[0]?.id || '',
            presentationDate: '',
            filesUrl: ''
        });
    };

    const handleDeleteHistoryEntry = async (id: string) => {
        if (confirm("¿Estás seguro de eliminar este registro histórico?")) {
            await db.deleteProjectFormatHistoryEntry(id);
            if (project?.id) {
                const updated = await db.getProjectFormatHistory(project.id);
                setHistoryEntries(updated);
            }
        }
    };

    const isEvaluationEnabled = useMemo(() => {
        if (!formData.formatId) return true;
        const currentFormat = formats.find(f => f.id === formData.formatId);
        if (!currentFormat) return true;
        const fn = currentFormat.name.toUpperCase();
        return fn.includes('111') || fn.includes('115') || fn.includes('ARTÍCULO') || fn.includes('ARTICULO') || fn.includes('ANTEPROYECTO');
    }, [formData.formatId, formats]);

    const [studentSearch, setStudentSearch] = useState('');
    const [teacherSearch, setTeacherSearch] = useState('');
    const [showStudentResults, setShowStudentResults] = useState(false);
    const [showTeacherResults, setShowTeacherResults] = useState(false);
    const [showTitleSuggestions, setShowTitleSuggestions] = useState(false);

    const hasInitializedRef = useRef<string | null>(null);

    const uniqueTitles = useMemo(() => {
        const titles = (existingProjects || [])
            .map(p => p.title)
            .filter(Boolean);
        return Array.from(new Set(titles));
    }, [existingProjects]);

    const filteredTitleSuggestions = useMemo(() => {
        const term = (formData.title || '').trim().toLowerCase();
        if (!term || term.length < 2) return [];
        return uniqueTitles.filter(title => 
            title.toLowerCase().includes(term) && 
            title.toLowerCase() !== term
        ).slice(0, 5);
    }, [formData.title, uniqueTitles]);

    useEffect(() => {
        const currentProjectId = project?.id || 'new';
        if (hasInitializedRef.current === currentProjectId) {
            return;
        }
        hasInitializedRef.current = currentProjectId;

        let inferredProgramId = project?.programId;
        if (!inferredProgramId && initialStudentIds.length > 0) {
             const firstLink = project?.id
                ? allProjectStudents.find(ps => ps.projectId === project.id && ps.studentId === initialStudentIds[0])
                : undefined;
             const student = allStudents.find(s => s.id === initialStudentIds[0]);
             const candidateProg = firstLink?.programId || student?.programId;
             if (candidateProg) {
                 inferredProgramId = candidateProg;
             }
        }

        const initialData: Partial<Project> = {
            title: '', presentationDate: '', filesUrl: '',
            statusId: project?.statusId || statuses.find(s => s.name.toLowerCase().includes('presentado'))?.id || statuses[0]?.id || '', 
            formatId: project?.formatId || formats[0]?.id || '',
            isApprovedByDirector: false, writtenGradeReviewer1: null,
            presentationGradeReviewer1: null, writtenGradeReviewer2: null,
            presentationGradeReviewer2: null, finalGrade: null,
            ...project,
            programId: project?.programId || inferredProgramId || programs[0]?.id || '' 
        };
        setFormData(initialData);
        setAssignments(initialAssignments.map(a => ({ teacherId: a.teacherId, roleId: a.roleId, tempId: Math.random() })));
        setAssignedStudentIds(initialStudentIds);
        const initProgMap: Record<string, string> = {};
        initialStudentIds.forEach(sid => {
            const link = project?.id
                ? allProjectStudents.find(ps => ps.projectId === project.id && ps.studentId === sid)
                : undefined;
            const st = allStudents.find(s => s.id === sid);
            const resolvedProg = link?.programId || st?.programId;
            if (resolvedProg) {
                initProgMap[sid] = resolvedProg;
            }
        });
        setStudentPrograms(initProgMap);
        setNewAssignment({ teacherId: '', roleId: '' });
        setSelectedStudent(null);
        setSelectedStudentProgramId('');
    }, [project, initialAssignments, initialStudentIds, statuses, formats, programs, allStudents, allProjectStudents]);

    const calculateFinalAverage = (data: Partial<Project>) => {
        const g1w = data.writtenGradeReviewer1;
        const g1p = data.presentationGradeReviewer1;
        const g2w = data.writtenGradeReviewer2;
        const g2p = data.presentationGradeReviewer2;

        let avg1 = 0; let count1 = 0;
        if (g1w !== null && g1w !== undefined) { avg1 += Number(g1w); count1++; }
        if (g1p !== null && g1p !== undefined) { avg1 += Number(g1p); count1++; }
        const finalAvg1 = count1 > 0 ? avg1 / count1 : null;

        let avg2 = 0; let count2 = 0;
        if (g2w !== null && g2w !== undefined) { avg2 += Number(g2w); count2++; }
        if (g2p !== null && g2p !== undefined) { avg2 += Number(g2p); count2++; }
        const finalAvg2 = count2 > 0 ? avg2 / count2 : null;

        if (finalAvg1 !== null && finalAvg2 !== null) {
            return Number(((finalAvg1 + finalAvg2) / 2).toFixed(2));
        } else if (finalAvg1 !== null) {
            return Number(finalAvg1.toFixed(2));
        } else if (finalAvg2 !== null) {
            return Number(finalAvg2.toFixed(2));
        }
        return null;
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        let finalValue: any = value;
        
        if (name === 'title') {
            finalValue = value.toUpperCase();
        } else if (type === 'number') {
            if (value === '') finalValue = null;
            else {
                const num = parseFloat(value);
                if (num < 1.0 || num > 5.0) return;
                finalValue = num;
            }
        }
        setFormData(prev => {
            const nextData = { ...prev, [name]: finalValue };
            if (name.includes('Grade')) nextData.finalGrade = calculateFinalAverage(nextData);
            return nextData;
        });
    };

    const handleAddAssignment = () => {
        if (newAssignment.teacherId && newAssignment.roleId) {
            if (assignments.some(a => a.teacherId === newAssignment.teacherId)) { alert('Docente ya asignado.'); return; }
            setAssignments(prev => [...prev, {...newAssignment, tempId: Math.random()}]);
            setNewAssignment({ teacherId: '', roleId: '' });
            setTeacherSearch('');
            setShowTeacherResults(false);
        }
    };

    const handleAddStudent = () => {
        if (selectedStudent && !assignedStudentIds.includes(selectedStudent.id)) {
            const finalProgId = selectedStudentProgramId || selectedStudent.programId || formData.programId || '';
            setStudentPrograms(prev => ({ ...prev, [selectedStudent.id]: finalProgId }));
            setAssignedStudentIds(prev => [...prev, selectedStudent.id]);

            // Si el proyecto aún no tiene un programa asignado, asignarle el programa del estudiante
            if (!formData.programId && finalProgId) {
                setFormData(prev => ({ ...prev, programId: finalProgId }));
            }

            setSelectedStudent(null);
            setSelectedStudentProgramId('');
            setStudentSearch('');
            setShowStudentResults(false);
        }
    };

    const handleUpdateStudentProgram = (studentId: string, newProgramId: string) => {
        setStudentPrograms(prev => ({ ...prev, [studentId]: newProgramId }));
    };

    const getPriorProjectsForStudent = useCallback((studentId: string) => {
        const linkedProjectIds = new Set(
            allProjectStudents
                .filter(ps => ps.studentId === studentId && ps.projectId !== project?.id)
                .map(ps => ps.projectId)
        );
        return existingProjects.filter(p => linkedProjectIds.has(p.id));
    }, [allProjectStudents, existingProjects, project?.id]);

    const removeStudent = (id: string) => {
        setAssignedStudentIds(prev => prev.filter(sid => sid !== id));
        setStudentPrograms(prev => {
            const next = { ...prev };
            delete next[id];
            return next;
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSaving) return;
        if (!formData.title?.trim() || !formData.presentationDate) { alert("Título y Fecha obligatorios."); return; }
        const dataToSave = { ...formData, finalGrade: calculateFinalAverage(formData) };
        setIsSaving(true);
        try { 
            await onSave(dataToSave, assignments, assignedStudentIds, studentPrograms); 
            onClose(); 
        }
        catch (error: any) { console.error(error); alert("Fallo al guardar: " + error.message); }
        finally { setIsSaving(false); }
    };
    
    const getTeacherName = (id: string) => teachers.find(t => t.id === id)?.name || 'Desconocido';
    const getRoleName = (id: string) => roles.find(r => r.id === id)?.name || 'Desconocido';
    const getStudentName = (id: string) => {
        const found = allStudents.find(s => s.id === id);
        return found ? found.name : 'Estudiante no encontrado';
    };

    const teacherGradingAccess = useMemo(() => {
        if (!user || !user.teacherId || !project?.id) {
            return {
                canGrade: false,
                canGradeReviewer1: false,
                canGradeReviewer2: false,
                reviewerSlot: null,
                isTutorRole: false,
                roleLabel: null
            };
        }
        return getTeacherGradingAccessForProject(project.id, allProjectTeachers, roles, user.teacherId);
    }, [user, project?.id, allProjectTeachers, roles]);

    const canGradeReviewer1 = isAdmin || teacherGradingAccess.canGradeReviewer1;
    const canGradeReviewer2 = isAdmin || teacherGradingAccess.canGradeReviewer2;

    // Búsqueda en tiempo real para Estudiantes
    const filteredStudentsList = useMemo(() => {
        if (studentSearch.length < 2) return [];
        return allStudents.filter(s => {
            const matchesSearch = s.name.toLowerCase().includes(studentSearch.toLowerCase()) || 
                                 String(s.cedula).includes(studentSearch);
            return !assignedStudentIds.includes(s.id) && matchesSearch;
        }).slice(0, 5); // Limitar a 5 para mejor UI
    }, [allStudents, studentSearch, assignedStudentIds]);

    // Búsqueda en tiempo real para Docentes
    const filteredTeachersList = useMemo(() => {
        if (teacherSearch.length < 2) return [];
        return teachers.filter(t => {
            return t.name.toLowerCase().includes(teacherSearch.toLowerCase()) || 
                   String(t.cedula).includes(teacherSearch);
        }).slice(0, 5);
    }, [teachers, teacherSearch]);

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-4">
                <div>
                    <label className="block text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1 ml-1">Título Institucional</label>
                    <div className="relative">
                        <input 
                            type="text" 
                            name="title" 
                            value={formData.title || ''} 
                            onChange={handleChange} 
                            onFocus={() => setShowTitleSuggestions(true)}
                            onBlur={() => {
                                // Slightly delay blur so onMouseDown can focus and select
                                setTimeout(() => setShowTitleSuggestions(false), 200);
                            }}
                            required 
                            className="block w-full px-4 py-2.5 border border-gray-300 rounded-xl shadow-sm focus:ring-uninunez-orange focus:border-uninunez-orange text-sm disabled:bg-gray-50 font-bold uppercase transition-all" 
                            disabled={!canEditDetails} 
                            autoComplete="off" 
                        />
                        {showTitleSuggestions && filteredTitleSuggestions.length > 0 && (
                            <ul className="absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                                {filteredTitleSuggestions.map((t, idx) => (
                                    <li 
                                        key={idx} 
                                        onMouseDown={() => { 
                                            const matchingP = existingProjects.find(p => p.title === t);
                                            if (matchingP) {
                                                setFormData(prev => ({ 
                                                    ...prev, 
                                                    title: t,
                                                    filesUrl: matchingP.filesUrl || '',
                                                    presentationDate: matchingP.presentationDate || '',
                                                    programId: matchingP.programId || prev.programId || '',
                                                    statusId: matchingP.statusId || prev.statusId || '',
                                                    formatId: matchingP.formatId || prev.formatId || ''
                                                }));

                                                const relatedLinks = allProjectStudents.filter(ps => ps.projectId === matchingP.id);
                                                const relatedStudentIds = relatedLinks.length > 0
                                                    ? Array.from(new Set(relatedLinks.map(ps => ps.studentId)))
                                                    : allStudents.filter(s => s.projectId === matchingP.id).map(s => s.id);
                                                if (relatedStudentIds.length > 0) {
                                                    setAssignedStudentIds(relatedStudentIds);
                                                    const relatedProgs: Record<string, string> = {};
                                                    relatedStudentIds.forEach(sid => {
                                                        const link = relatedLinks.find(ps => ps.studentId === sid);
                                                        const sObj = allStudents.find(s => s.id === sid);
                                                        const resolvedProg = link?.programId || sObj?.programId;
                                                        if (resolvedProg) relatedProgs[sid] = resolvedProg;
                                                    });
                                                    setStudentPrograms(prev => ({ ...prev, ...relatedProgs }));
                                                }

                                                if (allProjectTeachers) {
                                                    const relatedTeachers = allProjectTeachers
                                                        .filter(pt => pt.projectId === matchingP.id)
                                                        .map(pt => ({
                                                            teacherId: pt.teacherId,
                                                            roleId: pt.roleId,
                                                            tempId: Math.random()
                                                        }));
                                                    if (relatedTeachers.length > 0) {
                                                        setAssignments(relatedTeachers);
                                                    }
                                                }
                                            } else {
                                                setFormData(prev => ({ ...prev, title: t }));
                                            }
                                            setShowTitleSuggestions(false);
                                        }}
                                        className="px-4 py-3 hover:bg-uninunez-orange/5 cursor-pointer border-b border-gray-50 last:border-0"
                                    >
                                        <div className="text-[11px] font-bold text-uninunez-onix uppercase">{t}</div>
                                        <div className="text-[9px] text-uninunez-teal font-black uppercase mt-0.5">Auto-rellenar Datos, Integrantes y Docentes</div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
                
                <div>
                    <label className="block text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1 ml-1">URL de Archivos (Drive/Dropbox)</label>
                    <input type="url" name="filesUrl" value={formData.filesUrl || ''} onChange={handleChange} placeholder="https://..." className="block w-full px-4 py-2.5 border border-gray-300 rounded-xl shadow-sm focus:ring-uninunez-teal focus:border-uninunez-teal text-xs text-uninunez-teal font-mono disabled:bg-gray-50" disabled={!canEditDetails} autoComplete="off" />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1 ml-1">Fecha de Radicación</label>
                        <input type="date" name="presentationDate" value={formData.presentationDate || ''} onChange={handleChange} required className="block w-full px-4 py-2.5 border border-gray-300 rounded-xl shadow-sm focus:ring-uninunez-orange focus:border-uninunez-orange text-sm disabled:bg-gray-50" disabled={!canEditDetails}/>
                    </div>
                    <div>
                        <label className="block text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1 ml-1">Programa Académico Principal</label>
                        <select name="programId" value={formData.programId || ''} onChange={handleChange} required className="block w-full px-4 py-2.5 border border-gray-300 rounded-xl shadow-sm focus:ring-uninunez-orange focus:border-uninunez-orange text-sm disabled:bg-gray-50 font-bold text-uninunez-teal" disabled={!canEditDetails}>
                            {programs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1 ml-1">Estado del Proyecto</label>
                        <select name="statusId" value={formData.statusId || ''} onChange={handleChange} required className="block w-full px-4 py-2.5 border border-gray-300 rounded-xl shadow-sm focus:ring-uninunez-orange focus:border-uninunez-orange text-sm disabled:bg-gray-50 font-bold" disabled={!canEditDetails}>
                            {statuses.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="block text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1 ml-1">Formato de Trabajo</label>
                        <select name="formatId" value={formData.formatId || ''} onChange={handleChange} required className="block w-full px-4 py-2.5 border border-gray-300 rounded-xl shadow-sm focus:ring-uninunez-orange focus:border-uninunez-orange text-sm disabled:bg-gray-50 font-bold" disabled={!canEditDetails}>
                            {formats.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            {/* HISTORIAL DE FORMATOS PRESENTADOS */}
            {project?.id && (
                <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm space-y-4">
                    <div className="flex justify-between items-center border-b pb-3">
                        <div>
                            <h4 className="text-[10px] font-black text-uninunez-onix uppercase tracking-widest">Historial de Formatos</h4>
                            <p className="text-[9px] text-uninunez-ash font-medium mt-0.5">Avances de formatos presentados para este proyecto.</p>
                        </div>
                        {canEditDetails && (
                            <button
                                type="button"
                                onClick={() => {
                                    if (showAddHistory) {
                                        setShowAddHistory(false);
                                        setEditingHistoryEntry(null);
                                        setHistoryForm({
                                            formatId: formats[0]?.id || '',
                                            statusId: statuses[0]?.id || '',
                                            presentationDate: '',
                                            filesUrl: ''
                                        });
                                    } else {
                                        setShowAddHistory(true);
                                        setEditingHistoryEntry(null);
                                        setHistoryForm({
                                            formatId: formats[0]?.id || '',
                                            statusId: statuses[0]?.id || '',
                                            presentationDate: '',
                                            filesUrl: ''
                                        });
                                    }
                                }}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-uninunez-teal/10 hover:bg-uninunez-teal/20 text-uninunez-teal text-[10px] font-black uppercase tracking-wider transition-all"
                            >
                                <PlusIcon className="w-3.5 h-3.5" />
                                {showAddHistory ? 'Cancelar' : 'Agregar Avance'}
                            </button>
                        )}
                    </div>

                    {showAddHistory && (
                        <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 space-y-3 animate-fadeIn">
                            <p className="text-[9px] font-black text-uninunez-teal uppercase tracking-widest">
                                {editingHistoryEntry ? 'Editar Avance Histórico' : 'Registrar Avance Histórico'}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-[8px] font-black text-uninunez-ash uppercase tracking-widest mb-1">Formato</label>
                                    <select
                                        value={historyForm.formatId}
                                        onChange={(e) => setHistoryForm(prev => ({ ...prev, formatId: e.target.value }))}
                                        className="w-full text-xs border rounded-lg p-2 font-bold bg-white"
                                    >
                                        {formats.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[8px] font-black text-uninunez-ash uppercase tracking-widest mb-1">Estado</label>
                                    <select
                                        value={historyForm.statusId}
                                        onChange={(e) => setHistoryForm(prev => ({ ...prev, statusId: e.target.value }))}
                                        className="w-full text-xs border rounded-lg p-2 font-bold bg-white"
                                    >
                                        {statuses.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[8px] font-black text-uninunez-ash uppercase tracking-widest mb-1">Fecha de Radicación</label>
                                    <input
                                        type="date"
                                        value={historyForm.presentationDate}
                                        onChange={(e) => setHistoryForm(prev => ({ ...prev, presentationDate: e.target.value }))}
                                        className="w-full text-xs border rounded-lg p-2 bg-white"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[8px] font-black text-uninunez-ash uppercase tracking-widest mb-1">URL de Archivos</label>
                                    <input
                                        type="url"
                                        placeholder="https://..."
                                        value={historyForm.filesUrl}
                                        onChange={(e) => setHistoryForm(prev => ({ ...prev, filesUrl: e.target.value }))}
                                        className="w-full text-xs border rounded-lg p-2 font-mono bg-white"
                                    />
                                </div>
                            </div>
                            
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
                                <label className="flex items-center gap-2 select-none cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={syncProjectStatus}
                                        onChange={(e) => setSyncProjectStatus(e.target.checked)}
                                        className="rounded text-uninunez-teal focus:ring-uninunez-teal h-4 w-4"
                                    />
                                    <span className="text-[9px] font-black text-uninunez-onix uppercase tracking-wide">
                                        Sincronizar y actualizar también el estado actual del proyecto
                                    </span>
                                </label>
                                <div className="flex justify-end gap-2">
                                    {editingHistoryEntry && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setShowAddHistory(false);
                                                setEditingHistoryEntry(null);
                                                setHistoryForm({
                                                    formatId: formats[0]?.id || '',
                                                    statusId: statuses[0]?.id || '',
                                                    presentationDate: '',
                                                    filesUrl: ''
                                                });
                                            }}
                                            className="px-3 py-2 bg-gray-200 text-gray-700 rounded-lg text-[10px] font-black uppercase tracking-wider hover:bg-gray-300 transition-all"
                                        >
                                            Cancelar
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={handleSaveHistoryEntry}
                                        className="px-4 py-2 bg-uninunez-teal text-white rounded-lg text-[10px] font-black uppercase tracking-wider shadow-md hover:bg-uninunez-tealLight transition-all"
                                    >
                                        {editingHistoryEntry ? 'Guardar Cambios' : 'Guardar en Historial'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {combinedHistory.length === 0 ? (
                        <p className="text-[11px] text-uninunez-ash text-center py-4 bg-gray-50 rounded-xl font-medium">Ningún formato anterior registrado en el historial.</p>
                    ) : (
                        <div className="overflow-x-auto border border-gray-100 rounded-xl shadow-inner max-h-48 overflow-y-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="bg-gray-50 text-[9px] font-black text-uninunez-ash uppercase tracking-wider border-b border-gray-100">
                                    <tr>
                                        <th className="px-4 py-2.5">Formato</th>
                                        <th className="px-4 py-2.5">Fecha</th>
                                        <th className="px-4 py-2.5">Estado</th>
                                        <th className="px-4 py-2.5">Archivos</th>
                                        {canEditDetails && <th className="px-4 py-2.5 text-center">Acciones</th>}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                    {combinedHistory.map(entry => (
                                        <tr key={entry.id} className="hover:bg-gray-50/50 transition-colors">
                                            <td className="px-4 py-2.5 font-bold text-uninunez-onix">{formats.find(f => f.id === entry.formatId)?.name || 'Desconocido'}</td>
                                            <td className="px-4 py-2.5 font-medium text-uninunez-ash">{entry.presentationDate || 'S/D'}</td>
                                            <td className="px-4 py-2.5">
                                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
                                                    (statuses.find(s => s.id === entry.statusId)?.name || '').toLowerCase().includes('aprobado') ? 'bg-green-100 text-green-800' :
                                                    (statuses.find(s => s.id === entry.statusId)?.name || '').toLowerCase().includes('rechazado') ? 'bg-red-100 text-red-800' :
                                                    'bg-amber-100 text-amber-800'
                                                }`}>
                                                    {statuses.find(s => s.id === entry.statusId)?.name || 'Desconocido'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-2.5">
                                                {entry.filesUrl ? (
                                                    <a href={entry.filesUrl} target="_blank" rel="referrerPolicy='no-referrer' noopener noreferrer" className="text-uninunez-teal font-black hover:underline tracking-widest text-[9px]">VER ARCHIVOS</a>
                                                ) : (
                                                    <span className="text-gray-300 font-mono">-</span>
                                                )}
                                            </td>
                                            {canEditDetails && (
                                                <td className="px-4 py-2.5 text-center">
                                                    {entry.id !== 'current_active_temp' ? (
                                                        <div className="flex items-center justify-center gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setEditingHistoryEntry(entry);
                                                                    setShowAddHistory(true);
                                                                    setHistoryForm({
                                                                        formatId: entry.formatId,
                                                                        statusId: entry.statusId,
                                                                        presentationDate: entry.presentationDate,
                                                                        filesUrl: entry.filesUrl || ''
                                                                    });
                                                                }}
                                                                className="text-uninunez-teal hover:text-uninunez-tealLight p-1 rounded hover:bg-uninunez-teal/5 transition-colors"
                                                                title="Editar registro"
                                                            >
                                                                <EditIcon className="w-3.5 h-3.5" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteHistoryEntry(entry.id)}
                                                                className="text-red-400 hover:text-red-600 p-1 rounded hover:bg-red-50 transition-colors"
                                                                title="Eliminar registro"
                                                            >
                                                                <TrashIcon className="w-3.5 h-3.5" />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <span className="text-[8px] font-black text-uninunez-orange uppercase tracking-wider bg-uninunez-orange/10 px-1.5 py-0.5 rounded">Activo</span>
                                                    )}
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            <div className="bg-uninunez-onix/5 p-5 rounded-2xl border border-uninunez-onix/10 space-y-4">
                {!isEvaluationEnabled && (
                    <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3.5 text-xs font-bold leading-relaxed shadow-sm">
                        ⚠️ La evaluación y asignación de calificaciones están bloqueadas. Solo se activan cuando el formato del proyecto pertenece al <span className="font-extrabold text-uninunez-orange">Formato 111 (Anteproyecto)</span> o <span className="font-extrabold text-uninunez-orange">Formato 115 (Artículo Final)</span>.
                    </div>
                )}
                <div className="flex justify-between items-center border-b border-uninunez-onix/10 pb-3">
                    <h4 className="text-[10px] font-black text-uninunez-onix uppercase tracking-widest">Calificaciones</h4>
                    <div className="flex items-center gap-2">
                        <span className="text-[9px] font-bold text-uninunez-ash uppercase">Nota Final:</span>
                        <div className="bg-uninunez-orange text-white px-3 py-1 rounded-lg text-xs font-black shadow-md min-w-[50px] text-center">{formData.finalGrade?.toFixed(2) || '0.00'}</div>
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className={`p-4 rounded-xl border-2 transition-all ${isEvaluationEnabled && canGradeReviewer1 ? 'bg-white border-uninunez-teal/30 shadow-sm' : 'bg-gray-100 border-transparent opacity-60'}`}>
                        <p className="text-[10px] font-black text-uninunez-teal uppercase mb-3 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-uninunez-teal"></span> Evaluador 1</p>
                        <div className="grid grid-cols-2 gap-3">
                            <input type="number" step="0.1" name="writtenGradeReviewer1" placeholder="Escrito" value={formData.writtenGradeReviewer1 ?? ''} onChange={handleChange} disabled={!isEvaluationEnabled || !canGradeReviewer1} className="w-full text-xs border rounded-lg p-2 font-bold" />
                            <input type="number" step="0.1" name="presentationGradeReviewer1" placeholder="Sust." value={formData.presentationGradeReviewer1 ?? ''} onChange={handleChange} disabled={!isEvaluationEnabled || !canGradeReviewer1} className="w-full text-xs border rounded-lg p-2 font-bold" />
                        </div>
                    </div>
                    <div className={`p-4 rounded-xl border-2 transition-all ${isEvaluationEnabled && canGradeReviewer2 ? 'bg-white border-uninunez-teal/30 shadow-sm' : 'bg-gray-100 border-transparent opacity-60'}`}>
                        <p className="text-[10px] font-black text-uninunez-teal uppercase mb-3 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-uninunez-teal"></span> Evaluador 2</p>
                        <div className="grid grid-cols-2 gap-3">
                            <input type="number" step="0.1" name="writtenGradeReviewer2" placeholder="Escrito" value={formData.writtenGradeReviewer2 ?? ''} onChange={handleChange} disabled={!isEvaluationEnabled || !canGradeReviewer2} className="w-full text-xs border rounded-lg p-2 font-bold" />
                            <input type="number" step="0.1" name="presentationGradeReviewer2" placeholder="Sust." value={formData.presentationGradeReviewer2 ?? ''} onChange={handleChange} disabled={!isEvaluationEnabled || !canGradeReviewer2} className="w-full text-xs border rounded-lg p-2 font-bold" />
                        </div>
                    </div>
                </div>
            </div>
            
            <div className="pt-4 border-t border-gray-100">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
                    <h4 className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest ml-1">Integrantes (Estudiantes)</h4>
                    <span className="text-[9px] text-uninunez-teal font-semibold">
                        El programa del estudiante se puede actualizar al ingresarlo al proyecto
                    </span>
                </div>

                <div className="flex flex-wrap gap-2.5 mb-4">
                    {assignedStudentIds.length > 0 ? assignedStudentIds.map(sid => {
                        const student = allStudents.find(s => s.id === sid);
                        const currentProgramId = studentPrograms[sid] ?? student?.programId ?? '';
                        return (
                            <div key={sid} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white px-3.5 py-2.5 rounded-xl border border-gray-200 shadow-sm animate-fadeIn">
                                <div className="flex flex-col">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-[11px] font-bold text-gray-800">{student?.name || 'Desconocido'}</span>
                                        {student?.cedula && <span className="text-[9px] text-gray-400 font-mono">({student.cedula})</span>}
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-1">
                                        <span className="text-[8px] font-black text-uninunez-ash uppercase tracking-widest">Programa:</span>
                                        {canEditDetails ? (
                                            <select
                                                value={currentProgramId}
                                                onChange={(e) => handleUpdateStudentProgram(sid, e.target.value)}
                                                className="text-[9px] font-bold text-uninunez-teal bg-uninunez-teal/10 hover:bg-uninunez-teal/20 border border-uninunez-teal/30 rounded-lg px-2 py-0.5 outline-none transition-colors"
                                                title="Cambiar programa académico del estudiante"
                                            >
                                                <option value="">Sin programa asignado</option>
                                                {programs.map(p => (
                                                    <option key={p.id} value={p.id}>{p.name}</option>
                                                ))}
                                            </select>
                                        ) : (
                                            <span className="text-[8px] font-black text-uninunez-teal uppercase tracking-tighter">
                                                {programs.find(p => p.id === currentProgramId)?.name || 'Sin programa'}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {canEditDetails && (
                                    <button 
                                        type="button" 
                                        onClick={() => removeStudent(sid)} 
                                        className="text-red-400 hover:text-red-600 p-1 hover:bg-red-50 rounded-lg transition-colors self-end sm:self-center"
                                        title="Desvincular estudiante"
                                    >
                                        <TrashIcon className="h-3.5 w-3.5"/>
                                    </button>
                                )}
                            </div>
                        );
                    }) : <p className="text-[10px] text-gray-400 italic py-2">No hay estudiantes vinculados todavía.</p>}
                </div>

                {canEditDetails && (
                    <div className="relative bg-gray-50/70 p-4 rounded-2xl border-2 border-dashed border-gray-200 group focus-within:border-uninunez-orange transition-all space-y-3">
                        <div>
                            <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-1.5 ml-1">
                                Buscar estudiante para ingresar al proyecto
                            </label>
                            <div className="relative">
                                <input 
                                    type="text" 
                                    placeholder="Buscar por nombre o cédula..." 
                                    value={studentSearch}
                                    onChange={(e) => { 
                                        setStudentSearch(e.target.value.toUpperCase()); 
                                        setShowStudentResults(true); 
                                        if (selectedStudent && e.target.value !== selectedStudent.name) {
                                            setSelectedStudent(null);
                                        }
                                    }}
                                    onFocus={() => setShowStudentResults(true)}
                                    className="w-full px-4 py-2.5 text-xs border border-gray-200 rounded-xl focus:ring-2 focus:ring-uninunez-orange/30 focus:border-uninunez-orange outline-none font-bold uppercase bg-white shadow-sm"
                                    autoComplete="off"
                                />
                                {showStudentResults && filteredStudentsList.length > 0 && (
                                    <ul className="absolute z-50 w-full mt-1 bg-white border border-gray-100 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                                        {filteredStudentsList.map(s => {
                                            const sProg = programs.find(p => p.id === s.programId)?.name || 'Sin programa';
                                            const priorCount = getPriorProjectsForStudent(s.id).length;
                                            return (
                                                <li 
                                                    key={s.id} 
                                                    onClick={() => { 
                                                        setSelectedStudent(s); 
                                                        setStudentSearch(s.name); 
                                                        setShowStudentResults(false); 
                                                        setSelectedStudentProgramId(s.programId || formData.programId || programs[0]?.id || '');
                                                    }}
                                                    className="px-4 py-2.5 hover:bg-uninunez-orange/5 cursor-pointer border-b border-gray-50 last:border-0 flex justify-between items-center gap-2"
                                                >
                                                    <div>
                                                        <div className="text-[11px] font-black text-uninunez-onix">{s.name}</div>
                                                        <div className="text-[9px] text-uninunez-ash flex items-center gap-2">
                                                            <span>CC: {s.cedula}</span>
                                                            {priorCount > 0 && (
                                                                <span className="text-uninunez-orange font-bold">
                                                                    • {priorCount} {priorCount === 1 ? 'proyecto previo' : 'proyectos previos'}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <span className="text-[9px] font-bold text-uninunez-teal bg-uninunez-teal/10 px-2 py-0.5 rounded-md shrink-0">
                                                        {sProg}
                                                    </span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        </div>

                        {/* Panel de configuración de programa al ingresar el estudiante */}
                        {selectedStudent && (
                            <div className="bg-white p-3.5 rounded-xl border border-uninunez-orange/30 shadow-sm animate-fadeIn space-y-3">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-gray-100 pb-2">
                                    <div>
                                        <span className="text-[9px] font-black text-uninunez-ash uppercase tracking-wider">Estudiante Seleccionado:</span>
                                        <p className="text-xs font-black text-uninunez-onix">
                                            {selectedStudent.name} <span className="font-normal text-gray-500 font-mono text-[10px]">({selectedStudent.cedula})</span>
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedStudent(null);
                                            setStudentSearch('');
                                            setSelectedStudentProgramId('');
                                        }}
                                        className="text-[9px] text-gray-400 hover:text-red-500 underline font-medium self-start sm:self-auto"
                                    >
                                        Cancelar selección
                                    </button>
                                </div>
                                {(() => {
                                    const priorProjects = getPriorProjectsForStudent(selectedStudent.id);
                                    if (priorProjects.length === 0) return null;
                                    return (
                                        <div className="bg-uninunez-teal/5 border border-uninunez-teal/20 rounded-xl px-3 py-2 text-[10px] text-uninunez-onix">
                                            <span className="font-black text-uninunez-teal uppercase tracking-wider">Historial protegido:</span>{' '}
                                            Este estudiante registra <span className="font-bold">{priorProjects.length}</span> {priorProjects.length === 1 ? 'proyecto previo' : 'proyectos previos'}. Al vincularlo aquí se conservarán intactos sus proyectos y programas anteriores.
                                        </div>
                                    );
                                })()}

                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                                    <div className="sm:col-span-8">
                                        <div className="flex justify-between items-center mb-1">
                                            <label className="block text-[9px] font-black text-uninunez-onix uppercase tracking-wider">
                                                Programa Académico del Estudiante:
                                            </label>
                                            {formData.programId && (
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedStudentProgramId(formData.programId || '')}
                                                    className="text-[8px] font-black text-uninunez-teal hover:underline uppercase"
                                                    title="Asignar el mismo programa del proyecto"
                                                >
                                                    Usar programa del proyecto
                                                </button>
                                            )}
                                        </div>
                                        <select
                                            value={selectedStudentProgramId}
                                            onChange={(e) => setSelectedStudentProgramId(e.target.value)}
                                            className="w-full px-3 py-2 text-xs border border-gray-200 rounded-xl focus:ring-2 focus:ring-uninunez-teal/30 focus:border-uninunez-teal outline-none font-bold text-uninunez-teal bg-gray-50"
                                        >
                                            <option value="">Seleccionar Programa...</option>
                                            {programs.map(p => (
                                                <option key={p.id} value={p.id}>{p.name}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="sm:col-span-4">
                                        <button 
                                            type="button" 
                                            onClick={handleAddStudent} 
                                            className="w-full bg-uninunez-orange text-white py-2 px-4 rounded-xl text-[10px] font-black uppercase tracking-wider shadow-md hover:bg-uninunez-orangeLight active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                                        >
                                            <PlusIcon className="w-3.5 h-3.5 stroke-[3]" /> Vincular al Proyecto
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div className="pt-4 border-t border-gray-100">
                <h4 className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-4 ml-1">Asignaciones (Docentes)</h4>
                <div className="space-y-2 mb-4">
                    {assignments.map(a => (
                        <div key={a.tempId} className="flex justify-between items-center bg-white px-4 py-3 rounded-xl border border-gray-100 shadow-sm animate-fadeIn">
                            <span className="text-[11px] font-bold text-gray-700">{getTeacherName(a.teacherId)} — <span className="text-uninunez-teal uppercase font-black tracking-widest">{getRoleName(a.roleId)}</span></span>
                            {canEditDetails && <button type="button" onClick={() => setAssignments(prev => prev.filter(x => x.tempId !== a.tempId))} className="text-red-400 p-1 hover:bg-red-50 rounded-lg"><TrashIcon className="h-4 w-4"/></button>}
                        </div>
                    ))}
                </div>

                {canEditDetails && (
                    <div className="bg-gray-50/50 p-4 rounded-2xl border-2 border-dashed border-gray-200 group focus-within:border-uninunez-teal transition-all">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <div className="sm:col-span-6 relative">
                                <input 
                                    type="text" 
                                    placeholder="Buscar docente..." 
                                    value={teacherSearch}
                                    onChange={(e) => { setTeacherSearch(e.target.value.toUpperCase()); setShowTeacherResults(true); }}
                                    onFocus={() => setShowTeacherResults(true)}
                                    className="w-full px-4 py-2.5 text-xs border border-gray-200 rounded-xl outline-none font-bold uppercase"
                                    autoComplete="off"
                                />
                                {showTeacherResults && filteredTeachersList.length > 0 && (
                                    <ul className="absolute z-50 w-full mt-1 bg-white border border-gray-100 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                                        {filteredTeachersList.map(t => (
                                            <li 
                                                key={t.id} 
                                                onClick={() => { setNewAssignment(p => ({...p, teacherId: t.id})); setTeacherSearch(t.name); setShowTeacherResults(false); }}
                                                className="px-4 py-3 hover:bg-uninunez-teal/5 cursor-pointer border-b border-gray-50"
                                            >
                                                <div className="text-[11px] font-black text-uninunez-onix">{t.name}</div>
                                                <div className="text-[9px] text-uninunez-ash">{t.cedula}</div>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                            <div className="sm:col-span-4">
                                <select 
                                    value={newAssignment.roleId} 
                                    onChange={(e) => setNewAssignment(p => ({...p, roleId: e.target.value}))} 
                                    className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-xs bg-white font-bold"
                                >
                                    <option value="">Seleccionar Rol...</option>
                                    {roles.map(r => <option key={r.id} value={r.id}>{r.name.toUpperCase()}</option>)}
                                </select>
                            </div>
                            <button 
                                type="button" 
                                onClick={handleAddAssignment} 
                                disabled={!newAssignment.teacherId || !newAssignment.roleId}
                                className="sm:col-span-2 bg-uninunez-orange text-white rounded-xl text-[10px] font-black uppercase tracking-widest disabled:bg-gray-200 shadow-md transition-all active:scale-95"
                            >
                                OK
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <div className="flex justify-end gap-3 pt-6 border-t sticky bottom-0 bg-white/95 pb-2">
                <button type="button" onClick={onClose} disabled={isSaving} className="px-6 py-3 border-2 border-gray-100 rounded-xl text-[10px] font-black uppercase text-gray-400 hover:bg-gray-50 transition-all">Cancelar</button>
                <button type="submit" disabled={isSaving} className={`px-10 py-3 rounded-xl text-[10px] font-black uppercase shadow-xl transition-all ${isSaving ? 'bg-gray-400' : 'bg-uninunez-orange hover:bg-uninunez-orangeLight text-white active:scale-95'}`}>
                    {isSaving ? 'Guardando...' : project ? 'Actualizar Proyecto' : 'Guardar Proyecto'}
                </button>
            </div>
        </form>
    );
};

export const ProjectsPage: React.FC = () => {
    const { user, isAdmin, canEditProject, canGradeProject } = useAuth();
    const [projects, setProjects] = useState<Project[]>([]);
    const [students, setStudents] = useState<Student[]>([]);
    const [teachers, setTeachers] = useState<Teacher[]>([]);
    const [roles, setRoles] = useState<TeacherRole[]>([]);
    const [statuses, setStatuses] = useState<Status[]>([]);
    const [formats, setFormats] = useState<Format[]>([]);
    const [programs, setPrograms] = useState<Program[]>([]);
    const [projectTeachers, setProjectTeachers] = useState<ProjectTeacher[]>([]);
    const [projectStudents, setProjectStudents] = useState<ProjectStudent[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingProject, setEditingProject] = useState<Project | null>(null);
    const [deletingProject, setDeletingProject] = useState<Project | null>(null);
    const [userPerms, setUserPerms] = useState<Record<string, any>>({});
    const [searchTerm, setSearchTerm] = useState('');
    const [sortField, setSortField] = useState<'presentationDate' | 'updatedAt'>('presentationDate');
    const [sortDirection, setSortDirection] = useState<'desc' | 'asc'>('desc');

    const handleToggleSort = (field: 'presentationDate' | 'updatedAt') => {
        if (sortField === field) {
            setSortDirection(prev => (prev === 'desc' ? 'asc' : 'desc'));
        } else {
            setSortField(field);
            setSortDirection('desc');
        }
    };

    const getDateSortMs = (val?: string | null): number => {
        if (!val) return -Infinity;
        const str = String(val).trim();
        if (!str) return -Infinity;
        const dateOnly = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (dateOnly) {
            return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])).getTime();
        }
        const parsed = Date.parse(str);
        return Number.isFinite(parsed) ? parsed : -Infinity;
    };

    const formatUpdatedAtDisplay = (updatedAt?: string | null, fallbackDate?: string | null): string => {
        const raw = updatedAt || fallbackDate;
        if (!raw) return 'Sin fecha';
        const str = String(raw).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
        const dt = new Date(str);
        if (Number.isNaN(dt.getTime())) return fallbackDate || str;
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
    };

    const loadData = useCallback(async () => {
        setIsLoading(true);
        try {
            const [p, s, t, r, st, f, pt, pr] = await Promise.all([
                db.getProjects(), 
                db.getStudents(), 
                db.getTeachers(),
                db.getTeacherRoles(), 
                db.getStatuses(), 
                db.getFormats(),
                db.getProjectTeachers(),
                db.getPrograms()
            ]);
            const ps = await db.getProjectStudents(s);
            
            const perms: any = {};
            for (const project of p) {
                if (!user) {
                    perms[project.id] = { canEdit: false, grade: { canGrade: false, reviewerRole: null } };
                    continue;
                }
                if (isAdmin) {
                    perms[project.id] = { canEdit: true, grade: { canGrade: true, reviewerRole: 'admin' } };
                    continue;
                }
                if (user.role !== 'teacher' || !user.teacherId) {
                    perms[project.id] = { canEdit: false, grade: { canGrade: false, reviewerRole: null } };
                    continue;
                }
                
                const userAssignments = pt.filter(
                    ptEntry => ptEntry.projectId === project.id && ptEntry.teacherId === user.teacherId
                );
                
                const userRoles = userAssignments.map(assignment => {
                    return r.find(rol => rol.id === assignment.roleId)?.name || '';
                }).filter(Boolean);
                
                const canEdit = userRoles.some(role => role.toLowerCase().includes('director'));
                const reviewerRole = userRoles.find(role => isGradingRoleName(role));
                
                perms[project.id] = {
                    canEdit: canEdit,
                    grade: {
                        canGrade: !!reviewerRole,
                        reviewerRole: reviewerRole || null
                    }
                };
            }
            
            setProjects([...p]); 
            setStudents([...s]); 
            setTeachers([...t]); 
            setRoles([...r]); 
            setStatuses([...st]); 
            setFormats([...f]); 
            setPrograms([...pr]);
            setProjectTeachers([...pt]); 
            setProjectStudents([...ps]);
            setUserPerms(perms);
        } catch (error) { 
            console.error("Error al cargar datos:", error); 
        } finally { 
            setIsLoading(false); 
        }
    }, [user, isAdmin]);

    useEffect(() => { loadData(); }, [loadData]);

    const handleSave = async (
        projectData: Partial<Project>, 
        assignments: Array<{teacherId: string, roleId: string}>, 
        studentIds: string[],
        studentProgramsMap: Record<string, string> = {}
    ) => {
        try {
            let savedProject: Project;
            if (editingProject) {
                // Si el formato de trabajo o el estado han cambiado, asegurar de que guardamos el avance del formato ANTERIOR (ej. formato 111) antes del cambio a 115
                if (editingProject.formatId !== projectData.formatId || editingProject.statusId !== projectData.statusId) {
                    try {
                        const existingHistoryForOld = await db.getProjectFormatHistory(editingProject.id);
                        const foundOld = existingHistoryForOld.find(h => h.formatId === editingProject.formatId);
                        if (!foundOld) {
                            await db.saveProjectFormatHistoryEntry({
                                id: Date.now().toString(36) + Math.random().toString(36).substring(2),
                                projectId: editingProject.id,
                                formatId: editingProject.formatId,
                                statusId: editingProject.statusId,
                                presentationDate: editingProject.presentationDate,
                                filesUrl: editingProject.filesUrl || '',
                                writtenGradeReviewer1: editingProject.writtenGradeReviewer1,
                                presentationGradeReviewer1: editingProject.presentationGradeReviewer1,
                                writtenGradeReviewer2: editingProject.writtenGradeReviewer2,
                                presentationGradeReviewer2: editingProject.presentationGradeReviewer2,
                                finalGrade: editingProject.finalGrade,
                                createdAt: editingProject.updatedAt || editingProject.presentationDate || new Date().toISOString()
                            });
                        }
                    } catch (e) {
                        console.error("No se pudo pre-salvar formato histórico antiguo:", e);
                    }
                }
                savedProject = await db.updateProject({ ...editingProject, ...projectData } as Project);
            } else {
                savedProject = await db.addProject(projectData as Omit<Project, 'id'>);
            }

            // Guardar automáticamente en el historial de formatos presentados
            if (savedProject && savedProject.id) {
                const existingHistory = await db.getProjectFormatHistory(savedProject.id);
                // Si ya existe una entrada de historial para este mismo formatId en este proyecto, la actualizamos; de lo contrario, creamos una nueva.
                const found = existingHistory.find(h => h.formatId === savedProject.formatId);
                const historyEntryId = found ? found.id : (Date.now().toString(36) + Math.random().toString(36).substring(2));
                
                await db.saveProjectFormatHistoryEntry({
                    id: historyEntryId,
                    projectId: savedProject.id,
                    formatId: savedProject.formatId,
                    statusId: savedProject.statusId,
                    presentationDate: savedProject.presentationDate,
                    filesUrl: savedProject.filesUrl,
                    writtenGradeReviewer1: savedProject.writtenGradeReviewer1,
                    presentationGradeReviewer1: savedProject.presentationGradeReviewer1,
                    writtenGradeReviewer2: savedProject.writtenGradeReviewer2,
                    presentationGradeReviewer2: savedProject.presentationGradeReviewer2,
                    finalGrade: savedProject.finalGrade,
                    createdAt: savedProject.updatedAt || new Date().toISOString()
                });
            }

            if (!editingProject || isAdmin || userPerms[savedProject.id]?.canEdit) {
                await db.deleteProjectTeachersByProject(savedProject.id);
                for (const a of assignments) {
                    await db.addProjectTeacher({ projectId: savedProject.id, teacherId: a.teacherId, roleId: a.roleId });
                }
                
                await db.syncProjectStudents(
                    savedProject.id,
                    studentIds.map(sid => ({
                        studentId: sid,
                        programId: studentProgramsMap[sid] || null
                    }))
                );
            }
            
            await loadData(); 
            setIsModalOpen(false);
            setEditingProject(null);
        } catch (err: any) { 
            alert("Error al guardar: " + err.message);
        }
    };

    const handleDelete = async () => { 
        if (deletingProject) { 
            await db.deleteProject(deletingProject.id); 
            await loadData(); 
            setDeletingProject(null); 
        } 
    };

    const studentsById = useMemo(() => {
        const map = new Map<string, Student>();
        students.forEach(s => map.set(s.id, s));
        return map;
    }, [students]);

    const getStudentsForProject = useCallback((projectId: string): Student[] => {
        const linkedIds = projectStudents
            .filter(ps => ps.projectId === projectId)
            .map(ps => ps.studentId);
        const uniqueIds = Array.from(new Set(linkedIds));
        return uniqueIds
            .map(id => studentsById.get(id))
            .filter((s): s is Student => !!s);
    }, [projectStudents, studentsById]);

    const filteredProjects = useMemo(() => {
        const term = searchTerm.trim().toLowerCase();
        const baseList = !term
            ? [...projects]
            : projects.filter(p => {
                const titleMatch = p.title.toLowerCase().includes(term);
                const authorsMatch = getStudentsForProject(p.id)
                    .some(s => s.name.toLowerCase().includes(term));
                const teachersMatch = projectTeachers
                    .filter(pt => pt.projectId === p.id)
                    .some(pt => {
                        const teacher = teachers.find(t => t.id === pt.teacherId);
                        return teacher?.name.toLowerCase().includes(term);
                    });
                return titleMatch || authorsMatch || teachersMatch;
            });

        const dir = sortDirection === 'desc' ? -1 : 1;
        return baseList.sort((a, b) => {
            const primaryA = sortField === 'updatedAt'
                ? getDateSortMs(a.updatedAt || a.presentationDate)
                : getDateSortMs(a.presentationDate);
            const primaryB = sortField === 'updatedAt'
                ? getDateSortMs(b.updatedAt || b.presentationDate)
                : getDateSortMs(b.presentationDate);

            if (primaryA !== primaryB) {
                return (primaryA - primaryB) * dir;
            }

            const secondaryA = sortField === 'updatedAt'
                ? getDateSortMs(a.presentationDate)
                : getDateSortMs(a.updatedAt || a.presentationDate);
            const secondaryB = sortField === 'updatedAt'
                ? getDateSortMs(b.presentationDate)
                : getDateSortMs(b.updatedAt || b.presentationDate);

            if (secondaryA !== secondaryB) {
                return (secondaryA - secondaryB) * dir;
            }

            return a.title.localeCompare(b.title);
        });
    }, [projects, searchTerm, getStudentsForProject, teachers, projectTeachers, sortField, sortDirection]);
    
    return (
        <div className="space-y-6">
            <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-black text-uninunez-onix font-display uppercase tracking-tight">Banco de Proyectos</h1>
                    <p className="text-uninunez-ash text-sm font-medium">Gestión administrativa del ciclo de grado.</p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3 items-center">
                    <div className="relative w-full sm:w-72 group">
                        <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                            <SearchIcon className="h-4 w-4 text-gray-400 group-focus-within:text-uninunez-orange transition-colors" />
                        </div>
                        <input
                            type="text"
                            placeholder="Buscar por título o autor..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="block w-full pl-11 pr-4 py-3 bg-white border border-gray-200 rounded-2xl text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-uninunez-orange/20 focus:border-uninunez-orange transition-all shadow-sm"
                        />
                    </div>
                    {isAdmin && (
                        <button 
                            onClick={() => { setEditingProject(null); setIsModalOpen(true); }} 
                            className="w-full sm:w-auto bg-uninunez-orange text-white px-8 py-3.5 rounded-2xl flex items-center justify-center text-[11px] font-black uppercase tracking-widest shadow-2xl hover:bg-uninunez-orangeLight transition-all active:scale-95 whitespace-nowrap"
                        >
                            <PlusIcon className="h-5 w-5 mr-2"/> Nuevo Registro
                        </button>
                    )}
                </div>
            </div>

            <div className="bg-white shadow-sm border border-gray-100 rounded-[2rem] overflow-hidden min-h-[400px]">
                <div className="px-6 sm:px-8 py-4 border-b border-gray-100 bg-gray-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-[11px] font-bold text-gray-500">
                        Mostrando <span className="text-uninunez-onix font-black">{filteredProjects.length}</span> {filteredProjects.length === 1 ? 'proyecto' : 'proyectos'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest mr-1">Ordenar por:</span>
                        <button
                            type="button"
                            onClick={() => handleToggleSort('presentationDate')}
                            className={`px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1.5 cursor-pointer ${
                                sortField === 'presentationDate'
                                    ? 'bg-uninunez-orange/10 text-uninunez-orange border-uninunez-orange/30 shadow-xs'
                                    : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-uninunez-onix'
                            }`}
                            title="Ordenar por fecha de radicación"
                        >
                            <span>Radicación</span>
                            {sortField === 'presentationDate' && (
                                <span aria-hidden="true">{sortDirection === 'desc' ? '↓' : '↑'}</span>
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => handleToggleSort('updatedAt')}
                            className={`px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1.5 cursor-pointer ${
                                sortField === 'updatedAt'
                                    ? 'bg-uninunez-teal/10 text-uninunez-teal border-uninunez-teal/30 shadow-xs'
                                    : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-uninunez-onix'
                            }`}
                            title="Ordenar por fecha de última actualización"
                        >
                            <span>Última Actualización</span>
                            {sortField === 'updatedAt' && (
                                <span aria-hidden="true">{sortDirection === 'desc' ? '↓' : '↑'}</span>
                            )}
                        </button>
                    </div>
                </div>
                {isLoading ? (
                    <div className="flex flex-col items-center justify-center py-20">
                        <div className="w-12 h-12 border-4 border-uninunez-orange border-t-transparent rounded-full animate-spin"></div>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-gray-50/50 border-b border-gray-100">
                                <tr>
                                    <th className="px-8 py-5 text-[10px] font-black text-gray-400 uppercase tracking-widest">Proyecto</th>
                                    <th className="px-8 py-5 text-[10px] font-black text-gray-400 uppercase tracking-widest">Autores</th>
                                    <th className="px-8 py-5 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Nota</th>
                                    <th className="px-8 py-5 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {filteredProjects.length > 0 ? filteredProjects.map(p => (
                                    <tr key={p.id} className="hover:bg-gray-50/50 transition-colors group">
                                        <td className="px-8 py-6">
                                            {p.filesUrl ? (
                                                <a href={p.filesUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-uninunez-teal hover:text-uninunez-orange transition-colors decoration-dotted underline">{p.title}</a>
                                            ) : (
                                                <div className="text-sm font-bold text-uninunez-onix">{p.title}</div>
                                            )}
                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] mt-1.5 uppercase font-bold">
                                                <span className={sortField === 'presentationDate' ? 'text-uninunez-orange' : 'text-gray-400'}>
                                                    Radicación: {p.presentationDate || 'Sin fecha'}
                                                </span>
                                                <span
                                                    className={sortField === 'updatedAt' ? 'text-uninunez-teal' : 'text-gray-400'}
                                                    title={p.updatedAt ? 'Fecha de la última actualización registrada' : 'Sin actualizaciones posteriores a la radicación'}
                                                >
                                                    Últ. Actualización: {formatUpdatedAtDisplay(p.updatedAt, p.presentationDate)}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-8 py-6">
                                            <div className="flex flex-wrap gap-1">
                                                {getStudentsForProject(p.id).map(s => (
                                                    <span key={s.id} className="inline-block px-2 py-0.5 bg-gray-100 text-[9px] font-black text-gray-600 rounded uppercase">{s.name}</span>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="px-8 py-6 text-center">
                                            <span className={`px-3 py-1 text-sm font-black rounded-lg ${p.finalGrade && p.finalGrade >= 3.0 ? 'bg-jade/10 text-uninunez-jade' : 'bg-red-50 text-red-600'}`}>{p.finalGrade ? p.finalGrade.toFixed(2) : '---'}</span>
                                        </td>
                                        <td className="px-8 py-6 text-right">
                                            <div className="flex justify-end gap-2">
                                                {(isAdmin || userPerms[p.id]?.canEdit || userPerms[p.id]?.grade?.canGrade) && (
                                                    <button onClick={() => { setEditingProject(p); setIsModalOpen(true); }} className="p-2.5 bg-uninunez-teal/5 text-uninunez-teal hover:bg-uninunez-teal hover:text-white rounded-xl shadow-sm transition-all"><EditIcon className="h-5 w-5"/></button>
                                                )}
                                                {(isAdmin || userPerms[p.id]?.canEdit) && <button onClick={() => setDeletingProject(p)} className="p-2.5 bg-red-50 text-red-500 hover:bg-red-500 hover:text-white rounded-xl shadow-sm transition-all"><TrashIcon className="h-5 w-5"/></button>}
                                            </div>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr>
                                        <td colSpan={4} className="px-8 py-20 text-center">
                                            <div className="flex flex-col items-center gap-2">
                                                <SearchIcon className="h-10 w-10 text-gray-200" />
                                                <p className="text-gray-400 font-bold text-sm">No se encontraron proyectos que coincidan con tu búsqueda.</p>
                                                <button onClick={() => setSearchTerm('')} className="text-uninunez-orange text-xs font-black uppercase tracking-widest hover:underline mt-2">Limpiar búsqueda</button>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingProject ? 'Expediente' : 'Nuevo Registro'}>
                {isModalOpen && (
                    <ProjectForm 
                        project={editingProject} 
                        onSave={handleSave} 
                        onClose={() => setIsModalOpen(false)} 
                        statuses={statuses} 
                        formats={formats} 
                        programs={programs}
                        teachers={teachers} 
                        allStudents={students} 
                        roles={roles} 
                        initialAssignments={editingProject ? projectTeachers.filter(pt => pt.projectId === editingProject.id) : []} 
                        initialStudentIds={editingProject ? getStudentsForProject(editingProject.id).map(s => s.id) : []}
                        canEditDetails={editingProject ? (isAdmin || userPerms[editingProject.id]?.canEdit) : true} 
                        gradeInfo={editingProject ? userPerms[editingProject.id]?.grade : {canGrade: false, reviewerRole: null}} 
                        existingProjects={projects}
                        allProjectTeachers={projectTeachers}
                        allProjectStudents={projectStudents}
                    />
                )}
            </Modal>
            <ConfirmationDialog isOpen={!!deletingProject} onClose={() => setDeletingProject(null)} onConfirm={handleDelete} title="Borrar" message="¿Confirmas la eliminación permanente?" />
        </div>
    );
};
