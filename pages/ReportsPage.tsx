
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import React from 'react';
import { db } from '../services/database';
import { Project, Student, Teacher, Status, Format, Program, ProjectFormatHistory, ProjectStudent } from '../types';
import { arrayToCsv } from '../utils/csv';

// Informa a TypeScript sobre la variable global Chart de la CDN
declare var Chart: any;

import { Modal } from '../components/Modal';

interface ProjectStatusReport {
    'id': string;
    'Título del Proyecto': string;
    'Estado': string;
    'Formato': string;
    'Fecha de Presentación': string;
    'Última Actualización': string;
    'Estudiantes Asignados': string;
    'Programas de Estudiantes': string;
    'Docentes / Roles': string;
    'Enlace a Archivos': string;
}

interface TeacherWorkloadReport {
    'id': string;
    'Nombre del Docente': string;
    'Email': string;
    'Proyectos como Director': number;
    'Proyectos como Co-Director': number;
    'Proyectos como Evaluador': number;
    'Total de Proyectos': number;
}

interface ProgramSummaryReport {
    'id': string;
    'Programa': string;
    'Total Proyectos': number;
    'Estudiantes Vinculados': number;
    'Estudiantes Sin Proyecto': number;
}

interface UnassignedStudentsReport {
    'id': string;
    'Nombre del Estudiante': string;
    'Email': string;
    'Programa': string;
}

interface TeacherProgramWorkloadReport {
    'id': string;
    'Docente': string;
    'Programa': string;
    'Director': number;
    'Co-Director': number;
    'Evaluador': number;
    'Total': number;
}

interface TeacherProjectsDetailReport {
    'id': string;
    'Nombre del Docente': string;
    'Email del Docente': string;
    'Título del Proyecto': string;
    'Rol Asignado': string;
    'Estado del Proyecto': string;
    'Formato del Proyecto': string;
    'Fecha de Radicación': string;
    'Última Actualización': string;
}

interface GradedProjectsReport {
    'id': string;
    'Título del Proyecto': string;
    'Formato del Proyecto': string;
    'Programa Académico': string;
    'Evaluador 1 - Escrito': string;
    'Evaluador 1 - Sustentación': string;
    'Evaluador 2 - Escrito': string;
    'Evaluador 2 - Sustentación': string;
    'Nota Final': string;
    'Estado de Calificación': string;
    'Fecha de Radicación': string;
    'Última Actualización': string;
}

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

const toLocalDateKey = (val?: string | null): string => {
    if (!val) return '';
    const str = String(val).trim();
    const dateOnly = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnly) return dateOnly[1];
    const dt = new Date(str);
    if (Number.isNaN(dt.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
};

const formatUpdatedAtDisplay = (updatedAt?: string | null, fallbackDate?: string | null): string => {
    const raw = updatedAt || fallbackDate;
    if (!raw) return 'N/A';
    const str = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const dt = new Date(str);
    if (Number.isNaN(dt.getTime())) return fallbackDate || str;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
};

const parseGradeValue = (val: unknown): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : null;
};

const formatGradeValue = (val: unknown): string => {
    const num = parseGradeValue(val);
    return num !== null ? num.toFixed(2) : '---';
};

const computeEffectiveFinalGrade = (
    w1: number | null,
    p1: number | null,
    w2: number | null,
    p2: number | null,
    storedFinal: number | null
): number | null => {
    if (storedFinal !== null) return storedFinal;
    let avg1 = 0; let count1 = 0;
    if (w1 !== null) { avg1 += w1; count1++; }
    if (p1 !== null) { avg1 += p1; count1++; }
    const finalAvg1 = count1 > 0 ? avg1 / count1 : null;

    let avg2 = 0; let count2 = 0;
    if (w2 !== null) { avg2 += w2; count2++; }
    if (p2 !== null) { avg2 += p2; count2++; }
    const finalAvg2 = count2 > 0 ? avg2 / count2 : null;

    if (finalAvg1 !== null && finalAvg2 !== null) {
        return Number(((finalAvg1 + finalAvg2) / 2).toFixed(2));
    }
    if (finalAvg1 !== null) return Number(finalAvg1.toFixed(2));
    if (finalAvg2 !== null) return Number(finalAvg2.toFixed(2));
    return null;
};

interface ReportsPageProps {
    isPublicView?: boolean;
}

const ReportTableCard: React.FC<{ title: string; description: string; children: React.ReactNode; onExport: () => void; hasData: boolean; showExport?: boolean; headerActions?: React.ReactNode }> = ({ title, description, children, onExport, hasData, showExport = true, headerActions }) => (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-6 border-b bg-gray-50/50">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h3 className="text-xl font-bold text-uninunez-onix font-display uppercase tracking-tight">{title}</h3>
                    <p className="text-sm text-uninunez-ash mt-1">{description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    {headerActions}
                    {showExport && (
                        <button
                            onClick={onExport}
                            disabled={!hasData}
                            className="flex items-center gap-2 bg-uninunez-teal text-white px-5 py-2.5 rounded-lg hover:bg-uninunez-tealLight text-xs font-black shadow-lg transition-all disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed uppercase tracking-wider"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                            Descargar CSV
                        </button>
                    )}
                </div>
            </div>
        </div>
        <div className="overflow-x-auto scrollbar-thin">
            {children}
        </div>
    </div>
);

const ChartCard: React.FC<{ title: string; type: 'pie' | 'doughnut' | 'bar'; data: any; options?: any; heightClass?: string }> = ({ title, type, data, options = {}, heightClass = 'h-80' }) => {
    const chartRef = useRef<HTMLCanvasElement>(null);
    const chartInstance = useRef<any>(null);

    useEffect(() => {
        // Validación de carga de la librería Chart.js
        if (typeof Chart === 'undefined') {
            console.warn('Esperando carga de Chart.js...');
            return;
        }

        if (chartRef.current && data) {
            if (chartInstance.current) {
                chartInstance.current.destroy();
            }
            const ctx = chartRef.current.getContext('2d');
            chartInstance.current = new Chart(ctx, {
                type: type,
                data: data,
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            position: type === 'bar' ? 'top' : 'right',
                            labels: {
                                font: { size: 10, weight: '700', family: 'Montserrat' },
                                boxWidth: 12
                            }
                        },
                    },
                    ...options,
                },
            });
        }
        return () => {
            if (chartInstance.current) {
                chartInstance.current.destroy();
            }
        };
    }, [data, type, options]);

    return (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex flex-col h-full">
            <h3 className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-6 text-center border-b pb-2">{title}</h3>
            <div className={`relative flex-grow ${heightClass}`}>
                <canvas ref={chartRef}></canvas>
            </div>
        </div>
    );
};

const KpiCard: React.FC<{ title: string; value: number | string; icon: React.ReactNode; color: string }> = ({ title, value, icon, color }) => (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex items-center gap-4">
        <div className={`p-4 rounded-lg ${color} text-white shadow-lg`}>
            {icon}
        </div>
        <div>
            <p className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest">{title}</p>
            <p className="text-3xl font-black text-uninunez-onix mt-1">{value}</p>
        </div>
    </div>
);

export const ReportsPage: React.FC<ReportsPageProps> = ({ isPublicView = false }) => {
    const [projectStatus, setProjectStatus] = useState<ProjectStatusReport[]>([]);
    const [gradedProjects, setGradedProjects] = useState<GradedProjectsReport[]>([]);
    const [teacherWorkload, setTeacherWorkload] = useState<TeacherWorkloadReport[]>([]);
    const [teacherProgramWorkload, setTeacherProgramWorkload] = useState<TeacherProgramWorkloadReport[]>([]);
    const [teacherProjectsDetail, setTeacherProjectsDetail] = useState<TeacherProjectsDetailReport[]>([]);
    const [programSummary, setProgramSummary] = useState<ProgramSummaryReport[]>([]);
    const [unassignedStudents, setUnassignedStudents] = useState<UnassignedStudentsReport[]>([]);
    const [kpis, setKpis] = useState({ totalProjects: 0, totalTeachers: 0, totalStudents: 0, totalPrograms: 0 });

    const [projectStatusChartData, setProjectStatusChartData] = useState<any>(null);
    const [studentAssignmentChartData, setStudentAssignmentChartData] = useState<any>(null);
    const [teacherWorkloadChartData, setTeacherWorkloadChartData] = useState<any>(null);
    const [studentsPerProgramChartData, setStudentsPerProgramChartData] = useState<any>(null);
    const [projectsPerProgramChartData, setProjectsPerProgramChartData] = useState<any>(null);

    const [filters, setFilters] = useState({
        title: '',
        programId: '',
        statusId: '',
        formatId: '',
        teacherId: '',
        roleId: '',
        dateFilterField: 'presentationDate' as 'presentationDate' | 'updatedAt',
        startDate: '',
        endDate: '',
    });

    const [sortField, setSortField] = useState<'presentationDate' | 'updatedAt'>('presentationDate');
    const [sortDirection, setSortDirection] = useState<'desc' | 'asc'>('desc');
    const [teacherDetailSort, setTeacherDetailSort] = useState<'teacher' | 'presentationDate' | 'updatedAt'>('teacher');
    const [teacherDetailSortDir, setTeacherDetailSortDir] = useState<'asc' | 'desc'>('asc');

    const handleToggleProjectSort = (field: 'presentationDate' | 'updatedAt') => {
        if (sortField === field) {
            setSortDirection(prev => (prev === 'desc' ? 'asc' : 'desc'));
        } else {
            setSortField(field);
            setSortDirection('desc');
        }
    };

    const handleToggleTeacherDetailSort = (field: 'teacher' | 'presentationDate' | 'updatedAt') => {
        if (teacherDetailSort === field) {
            setTeacherDetailSortDir(prev => (prev === 'desc' ? 'asc' : 'desc'));
        } else {
            setTeacherDetailSort(field);
            setTeacherDetailSortDir(field === 'teacher' ? 'asc' : 'desc');
        }
    };

    const [allPrograms, setAllPrograms] = useState<Program[]>([]);
    const [allStatuses, setAllStatuses] = useState<Status[]>([]);
    const [allFormats, setAllFormats] = useState<Format[]>([]);
    const [allTeachers, setAllTeachers] = useState<Teacher[]>([]);
    const [allStudents, setAllStudents] = useState<Student[]>([]);
    const [allProjects, setAllProjects] = useState<Project[]>([]);
    const [allProjectTeachers, setAllProjectTeachers] = useState<any[]>([]);
    const [allProjectStudents, setAllProjectStudents] = useState<ProjectStudent[]>([]);
    const [allRoles, setAllRoles] = useState<any[]>([]);

    const [detailModal, setDetailModal] = useState<{
        type: 'project' | 'teacher' | 'program' | 'student';
        id: string;
        title: string;
    } | null>(null);

    const [selectedProjectHistory, setSelectedProjectHistory] = useState<ProjectFormatHistory[]>([]);
    const [activeTab, setActiveTab] = useState<'visual' | 'projects' | 'graded-projects' | 'teachers-roles' | 'programs' | 'workload' | 'unassigned'>('visual');

    useEffect(() => {
        if (detailModal && detailModal.type === 'project') {
            db.getProjectFormatHistory(detailModal.id).then(setSelectedProjectHistory);
        } else {
            setSelectedProjectHistory([]);
        }
    }, [detailModal]);

    const loadReportData = useCallback(async (currentFilters: any) => {
        const [projects, students, teachers, roles, statuses, formats, projectTeachers, programs, allHistories] = await Promise.all([
            db.getProjects(),
            db.getStudents(),
            db.getTeachers(),
            db.getTeacherRoles(),
            db.getStatuses(),
            db.getFormats(),
            db.getProjectTeachers(),
            db.getPrograms(),
            db.getAllProjectFormatHistories()
        ]);

        const projectStudents = await db.getProjectStudents(students);

        setAllProjects(projects);
        setAllStudents(students);
        setAllTeachers(teachers);
        setAllPrograms(programs);
        setAllStatuses(statuses);
        setAllFormats(formats);
        setAllProjectTeachers(projectTeachers);
        setAllProjectStudents(projectStudents);
        setAllRoles(roles);

        const studentsById = new Map<string, Student>();
        students.forEach(s => studentsById.set(s.id, s));

        const linksByProject = new Map<string, ProjectStudent[]>();
        const linksByStudent = new Map<string, ProjectStudent[]>();
        projectStudents.forEach(ps => {
            const pList = linksByProject.get(ps.projectId) || [];
            pList.push(ps);
            linksByProject.set(ps.projectId, pList);

            const sList = linksByStudent.get(ps.studentId) || [];
            sList.push(ps);
            linksByStudent.set(ps.studentId, sList);
        });

        let filteredProjects = projects;

        if (currentFilters.title) {
            filteredProjects = filteredProjects.filter(p => p.title.toLowerCase().includes(currentFilters.title.toLowerCase()));
        }
        if (currentFilters.statusId) {
            filteredProjects = filteredProjects.filter(p => p.statusId === currentFilters.statusId);
        }
        if (currentFilters.formatId) {
            filteredProjects = filteredProjects.filter(p => p.formatId === currentFilters.formatId);
        }
        const getFilterDateKey = (p: Project) =>
            currentFilters.dateFilterField === 'updatedAt'
                ? toLocalDateKey(p.updatedAt || p.presentationDate)
                : toLocalDateKey(p.presentationDate);

        if (currentFilters.startDate) {
            filteredProjects = filteredProjects.filter(p => {
                const key = getFilterDateKey(p);
                return key !== '' && key >= currentFilters.startDate;
            });
        }
        if (currentFilters.endDate) {
            filteredProjects = filteredProjects.filter(p => {
                const key = getFilterDateKey(p);
                return key !== '' && key <= currentFilters.endDate;
            });
        }
        if (currentFilters.teacherId || currentFilters.roleId) {
            const projectIdsForTeacher = projectTeachers
                .filter(pt => {
                    const matchTeacher = !currentFilters.teacherId || pt.teacherId === currentFilters.teacherId;
                    const matchRole = !currentFilters.roleId || pt.roleId === currentFilters.roleId;
                    return matchTeacher && matchRole;
                })
                .map(pt => pt.projectId);
            filteredProjects = filteredProjects.filter(p => projectIdsForTeacher.includes(p.id));
        }
        if (currentFilters.programId) {
            const studentProjectIds = new Set(
                projectStudents
                    .filter(ps => {
                        const st = studentsById.get(ps.studentId);
                        const effectiveProgId = ps.programId || st?.programId;
                        return effectiveProgId === currentFilters.programId;
                    })
                    .map(ps => ps.projectId)
            );
            filteredProjects = filteredProjects.filter(p => p.programId === currentFilters.programId || studentProjectIds.has(p.id));
        }

        const filteredProjectIds = new Set(filteredProjects.map(p => p.id));
        
        // KPI Data
        setKpis({
            totalProjects: filteredProjects.length,
            totalTeachers: teachers.length,
            totalStudents: students.length,
            totalPrograms: programs.length
        });

        const projectStatusData: ProjectStatusReport[] = filteredProjects.map(p => {
            const projectLinks = linksByProject.get(p.id) || [];
            const assignedStudentEntries = projectLinks
                .map(link => ({
                    link,
                    student: studentsById.get(link.studentId)
                }))
                .filter((entry): entry is { link: ProjectStudent; student: Student } => !!entry.student);

            const studentNames = assignedStudentEntries.map(e => e.student.name).join(', ');
            const studentPrograms = [...new Set(assignedStudentEntries.map(e => {
                const progId = e.link.programId || e.student.programId || p.programId;
                return programs.find(prog => prog.id === progId)?.name || 'N/A';
            }))].join(', ');
            
            const assignedTeachers = projectTeachers
                .filter(pt => pt.projectId === p.id)
                .map(pt => {
                    const t = teachers.find(teach => teach.id === pt.teacherId);
                    const r = roles.find(rol => rol.id === pt.roleId);
                    return `${t?.name || 'N/A'} [${r?.name || 'N/A'}]`;
                })
                .join('; ');
            
            return {
                'id': p.id,
                'Título del Proyecto': p.title, 
                'Estado': statuses.find(s => s.id === p.statusId)?.name || 'N/A', 
                'Formato': formats.find(f => f.id === p.formatId)?.name || 'N/A',
                'Fecha de Presentación': p.presentationDate, 
                'Última Actualización': formatUpdatedAtDisplay(p.updatedAt, p.presentationDate),
                'Estudiantes Asignados': studentNames || 'Ninguno',
                'Programas de Estudiantes': studentPrograms || 'N/A',
                'Docentes / Roles': assignedTeachers || 'Ninguno',
                'Enlace a Archivos': p.filesUrl || 'Sin enlace'
            };
        });
        setProjectStatus(projectStatusData);

        const workloadData: TeacherWorkloadReport[] = teachers.filter(t => !currentFilters.teacherId || t.id === currentFilters.teacherId).map(teacher => {
            const assignments = projectTeachers.filter(pt => 
                pt.teacherId === teacher.id && 
                filteredProjectIds.has(pt.projectId) &&
                (!currentFilters.roleId || pt.roleId === currentFilters.roleId)
            );
            let directorCount = 0, coDirectorCount = 0, evaluatorCount = 0;
            assignments.forEach(assignment => {
                const roleName = roles.find(r => r.id === assignment.roleId)?.name.toLowerCase() || '';
                
                // Clasificación precisa basada en los roles del sistema
                const isCoDirector = roleName.includes('co-director') || roleName.includes('codirector') || roleName.includes('coasesor') || roleName.includes('cotutor');
                const isDirector = (roleName.includes('director') || roleName.includes('asesor') || roleName.includes('tutor')) && !isCoDirector;
                const isEvaluator = roleName.includes('evaluador') || roleName.includes('jurado') || roleName.includes('revisor') || roleName.includes('lector');

                if (isDirector) directorCount++;
                else if (isCoDirector) coDirectorCount++;
                else if (isEvaluator) evaluatorCount++;
                else evaluatorCount++; 
            });
            return {
                'id': teacher.id,
                'Nombre del Docente': teacher.name, 'Email': teacher.email, 'Proyectos como Director': directorCount,
                'Proyectos como Co-Director': coDirectorCount, 'Proyectos como Evaluador': evaluatorCount, 'Total de Proyectos': assignments.length,
            };
        }).filter(t => t['Total de Proyectos'] > 0).sort((a, b) => b['Total de Proyectos'] - a['Total de Proyectos']);
        setTeacherWorkload(workloadData);

        // New Report: Projects per Teacher and Program
        const teacherProgramData: TeacherProgramWorkloadReport[] = [];
        teachers.filter(t => !currentFilters.teacherId || t.id === currentFilters.teacherId).forEach(teacher => {
            const teacherAssignments = projectTeachers.filter(pt => 
                pt.teacherId === teacher.id && 
                filteredProjectIds.has(pt.projectId) &&
                (!currentFilters.roleId || pt.roleId === currentFilters.roleId)
            );
            
            // Group assignments by program
            const programGroups: { [programId: string]: { director: number, coDirector: number, evaluator: number, total: number } } = {};
            
            teacherAssignments.forEach(assignment => {
                const project = projects.find(p => p.id === assignment.projectId);
                if (!project) return;
                
                const programId = project.programId;
                if (!programGroups[programId]) {
                    programGroups[programId] = { director: 0, coDirector: 0, evaluator: 0, total: 0 };
                }
                
                const roleName = roles.find(r => r.id === assignment.roleId)?.name.toLowerCase() || '';
                
                const isCoDirector = roleName.includes('co-director') || roleName.includes('codirector') || roleName.includes('coasesor') || roleName.includes('cotutor');
                const isDirector = (roleName.includes('director') || roleName.includes('asesor') || roleName.includes('tutor')) && !isCoDirector;

                if (isDirector) {
                    programGroups[programId].director++;
                } else if (isCoDirector) {
                    programGroups[programId].coDirector++;
                } else {
                    programGroups[programId].evaluator++;
                }
                programGroups[programId].total++;
            });
            
            Object.entries(programGroups).forEach(([programId, counts]) => {
                const program = programs.find(pr => pr.id === programId);
                teacherProgramData.push({
                    'id': `${teacher.id}_${programId}`,
                    'Docente': teacher.name,
                    'Programa': program?.name || 'N/A',
                    'Director': counts.director,
                    'Co-Director': counts.coDirector,
                    'Evaluador': counts.evaluator,
                    'Total': counts.total
                });
            });
        });
        setTeacherProgramWorkload(teacherProgramData.sort((a, b) => a.Docente.localeCompare(b.Docente)));

        const programSummaryData: ProgramSummaryReport[] = programs.map(p => {
            const projectsInProgram = filteredProjects.filter(proj => proj.programId === p.id);
            const studentsInProgram = students.filter(s => s.programId === p.id);
            const linkedStudents = studentsInProgram.filter(s =>
                (linksByStudent.get(s.id) || []).some(link => filteredProjectIds.has(link.projectId))
            );
            return {
                'id': p.id,
                'Programa': p.name,
                'Total Proyectos': projectsInProgram.length,
                'Estudiantes Vinculados': linkedStudents.length,
                'Estudiantes Sin Proyecto': studentsInProgram.length - linkedStudents.length
            };
        }).filter(p => p['Total Proyectos'] > 0 || p['Estudiantes Vinculados'] > 0).sort((a, b) => b['Total Proyectos'] - a['Total Proyectos']);
        setProgramSummary(programSummaryData);
        
        const unassignedStudentsList = students.filter(s =>
            (linksByStudent.get(s.id) || []).length === 0 &&
            (!currentFilters.programId || s.programId === currentFilters.programId)
        );
        setUnassignedStudents(unassignedStudentsList.map(s => ({ 
                'id': s.id,
                'Nombre del Estudiante': s.name, 
                'Email': s.email, 
                'Programa': programs.find(p => p.id === s.programId)?.name || 'N/A' 
        })));

        const uninunezColors = ['#F07E12', '#249A8C', '#3C3C3B', '#F39200', '#14AA9F', '#2FAC66', '#575756'];
        const statusCounts = statuses.map(status => ({ name: status.name, count: filteredProjects.filter(p => p.statusId === status.id).length }));
        setProjectStatusChartData({
            labels: statusCounts.map(s => s.name),
            datasets: [{ label: 'Proyectos', data: statusCounts.map(s => s.count), backgroundColor: uninunezColors, borderColor: '#ffffff', borderWidth: 2 }]
        });
        
        const studentUniverse = currentFilters.programId ? students.filter(s => s.programId === currentFilters.programId) : students;
        setStudentAssignmentChartData({
            labels: ['Vinculados', 'Sin Proyecto'],
            datasets: [{ data: [studentUniverse.length - unassignedStudentsList.length, unassignedStudentsList.length], backgroundColor: ['#249A8C', '#E5E7EB'], borderColor: '#ffffff', borderWidth: 2 }]
        });

        const studentsPerProgramCounts = programs.map(program => ({
            name: program.name,
            count: students.filter(s => s.programId === program.id).length
        }));
        setStudentsPerProgramChartData({
            labels: studentsPerProgramCounts.map(p => p.name),
            datasets: [{ label: 'Estudiantes', data: studentsPerProgramCounts.map(p => p.count), backgroundColor: uninunezColors, borderColor: '#ffffff', borderWidth: 2 }]
        });

        const projectsPerProgramCounts = programs.map(program => ({
            name: program.name,
            count: projects.filter(p => p.programId === program.id).length
        }));
        setProjectsPerProgramChartData({
            labels: projectsPerProgramCounts.map(p => p.name),
            datasets: [{ label: 'Proyectos', data: projectsPerProgramCounts.map(p => p.count), backgroundColor: uninunezColors, borderColor: '#ffffff', borderWidth: 2 }]
        });

        // Compile detailed assignments list of teachers and projects (Tutor, Co-tutor, Reviewer etc.)
        const teacherProjectsDetailData: TeacherProjectsDetailReport[] = [];
        projectTeachers.forEach(ptEntry => {
            // Must belong to a filtered project
            if (!filteredProjectIds.has(ptEntry.projectId)) return;
            
            // If teacherId filter is active, must match
            if (currentFilters.teacherId && ptEntry.teacherId !== currentFilters.teacherId) return;

            // If roleId filter is active, must match
            if (currentFilters.roleId && ptEntry.roleId !== currentFilters.roleId) return;

            const teacher = teachers.find(t => t.id === ptEntry.teacherId);
            const project = projects.find(p => p.id === ptEntry.projectId);
            const role = roles.find(r => r.id === ptEntry.roleId);
            
            if (teacher && project) {
                const statusName = statuses.find(s => s.id === project.statusId)?.name || 'N/A';
                const formatName = formats.find(f => f.id === project.formatId)?.name || 'N/A';
                
                teacherProjectsDetailData.push({
                    'id': `${project.id}_${teacher.id}`,
                    'Nombre del Docente': teacher.name,
                    'Email del Docente': teacher.email || 'N/A',
                    'Título del Proyecto': project.title,
                    'Rol Asignado': role?.name || 'N/A',
                    'Estado del Proyecto': statusName,
                    'Formato del Proyecto': formatName,
                    'Fecha de Radicación': project.presentationDate || 'N/A',
                    'Última Actualización': formatUpdatedAtDisplay(project.updatedAt, project.presentationDate)
                });
            }
        });

        teacherProjectsDetailData.sort((a, b) => {
            const cmpTeacher = a['Nombre del Docente'].localeCompare(b['Nombre del Docente']);
            if (cmpTeacher !== 0) return cmpTeacher;
            return a['Rol Asignado'].localeCompare(b['Rol Asignado']);
        });

        setTeacherProjectsDetail(teacherProjectsDetailData);

        const historiesByProject = new Map<string, ProjectFormatHistory[]>();
        allHistories.forEach(entry => {
            const list = historiesByProject.get(entry.projectId) || [];
            list.push(entry);
            historiesByProject.set(entry.projectId, list);
        });

        const gradedProjectsData: GradedProjectsReport[] = [];
        filteredProjects.forEach(p => {
            let w1 = parseGradeValue(p.writtenGradeReviewer1);
            let p1 = parseGradeValue(p.presentationGradeReviewer1);
            let w2 = parseGradeValue(p.writtenGradeReviewer2);
            let p2 = parseGradeValue(p.presentationGradeReviewer2);
            let fg = parseGradeValue(p.finalGrade);
            let displayFormatId = p.formatId;

            const hasProjectGrades =
                w1 !== null || p1 !== null || w2 !== null || p2 !== null || fg !== null;

            if (!hasProjectGrades) {
                const projectHistories = historiesByProject.get(p.id) || [];
                const gradedHistories = projectHistories.filter(h =>
                    parseGradeValue(h.writtenGradeReviewer1) !== null ||
                    parseGradeValue(h.presentationGradeReviewer1) !== null ||
                    parseGradeValue(h.writtenGradeReviewer2) !== null ||
                    parseGradeValue(h.presentationGradeReviewer2) !== null ||
                    parseGradeValue(h.finalGrade) !== null
                );

                if (gradedHistories.length === 0) return;

                gradedHistories.sort((a, b) => {
                    const timeA = new Date(a.createdAt || a.presentationDate || 0).getTime();
                    const timeB = new Date(b.createdAt || b.presentationDate || 0).getTime();
                    return timeB - timeA;
                });

                const latest = gradedHistories[0];
                w1 = parseGradeValue(latest.writtenGradeReviewer1);
                p1 = parseGradeValue(latest.presentationGradeReviewer1);
                w2 = parseGradeValue(latest.writtenGradeReviewer2);
                p2 = parseGradeValue(latest.presentationGradeReviewer2);
                fg = parseGradeValue(latest.finalGrade);
                if (latest.formatId) displayFormatId = latest.formatId;
            }

            const effectiveFinal = computeEffectiveFinalGrade(w1, p1, w2, p2, fg);
            const filledCount = [w1, p1, w2, p2].filter(g => g !== null).length;
            const gradeCompleteness =
                filledCount === 4
                    ? 'Completa (4/4)'
                    : filledCount > 0
                        ? `Parcial (${filledCount}/4)`
                        : 'Nota Final Registrada';

            const programName = programs.find(pr => pr.id === p.programId)?.name || 'N/A';
            const formatName = formats.find(f => f.id === displayFormatId)?.name || 'N/A';

            gradedProjectsData.push({
                'id': p.id,
                'Título del Proyecto': p.title,
                'Formato del Proyecto': formatName,
                'Programa Académico': programName,
                'Evaluador 1 - Escrito': formatGradeValue(w1),
                'Evaluador 1 - Sustentación': formatGradeValue(p1),
                'Evaluador 2 - Escrito': formatGradeValue(w2),
                'Evaluador 2 - Sustentación': formatGradeValue(p2),
                'Nota Final': formatGradeValue(effectiveFinal),
                'Estado de Calificación': gradeCompleteness,
                'Fecha de Radicación': p.presentationDate || 'N/A',
                'Última Actualización': formatUpdatedAtDisplay(p.updatedAt, p.presentationDate)
            });
        });
        setGradedProjects(gradedProjectsData);

        setTeacherWorkloadChartData({
            labels: workloadData.slice(0, 10).map(w => w['Nombre del Docente']),
            datasets: [
                { label: 'Director', data: workloadData.slice(0, 10).map(w => w['Proyectos como Director']), backgroundColor: '#F07E12' },
                { label: 'Co-Director', data: workloadData.slice(0, 10).map(w => w['Proyectos como Co-Director']), backgroundColor: '#F39200' },
                { label: 'Evaluador', data: workloadData.slice(0, 10).map(w => w['Proyectos como Evaluador']), backgroundColor: '#249A8C' },
            ]
        });
    }, []);

    useEffect(() => {
        const initData = async () => {
            const [pr, st, te, fo] = await Promise.all([
                db.getPrograms(),
                db.getStatuses(),
                db.getTeachers(),
                db.getFormats()
            ]);
            setAllPrograms(pr);
            setAllStatuses(st);
            setAllTeachers(te);
            setAllFormats(fo);
            loadReportData({
                title: '', programId: '', statusId: '',
                formatId: '', teacherId: '', roleId: '',
                dateFilterField: 'presentationDate', startDate: '', endDate: '',
            });
        };
        initData();
    }, [loadReportData]);

    const projectsById = useMemo(() => {
        const map = new Map<string, Project>();
        allProjects.forEach(p => map.set(p.id, p));
        return map;
    }, [allProjects]);

    const compareProjectsByDates = useCallback((projA: Project | undefined, projB: Project | undefined, field: 'presentationDate' | 'updatedAt', direction: 'desc' | 'asc', titleA: string, titleB: string) => {
        const dir = direction === 'desc' ? -1 : 1;
        const primaryA = field === 'updatedAt'
            ? getDateSortMs(projA?.updatedAt || projA?.presentationDate)
            : getDateSortMs(projA?.presentationDate);
        const primaryB = field === 'updatedAt'
            ? getDateSortMs(projB?.updatedAt || projB?.presentationDate)
            : getDateSortMs(projB?.presentationDate);

        if (primaryA !== primaryB) return (primaryA - primaryB) * dir;

        const secondaryA = field === 'updatedAt'
            ? getDateSortMs(projA?.presentationDate)
            : getDateSortMs(projA?.updatedAt || projA?.presentationDate);
        const secondaryB = field === 'updatedAt'
            ? getDateSortMs(projB?.presentationDate)
            : getDateSortMs(projB?.updatedAt || projB?.presentationDate);

        if (secondaryA !== secondaryB) return (secondaryA - secondaryB) * dir;

        return titleA.localeCompare(titleB);
    }, []);

    const sortedProjectStatus = useMemo(() => {
        return [...projectStatus].sort((a, b) =>
            compareProjectsByDates(
                projectsById.get(a.id),
                projectsById.get(b.id),
                sortField,
                sortDirection,
                a['Título del Proyecto'],
                b['Título del Proyecto']
            )
        );
    }, [projectStatus, projectsById, sortField, sortDirection, compareProjectsByDates]);

    const sortedGradedProjects = useMemo(() => {
        return [...gradedProjects].sort((a, b) =>
            compareProjectsByDates(
                projectsById.get(a.id),
                projectsById.get(b.id),
                sortField,
                sortDirection,
                a['Título del Proyecto'],
                b['Título del Proyecto']
            )
        );
    }, [gradedProjects, projectsById, sortField, sortDirection, compareProjectsByDates]);

    const sortedTeacherProjectsDetail = useMemo(() => {
        return [...teacherProjectsDetail].sort((a, b) => {
            if (teacherDetailSort === 'teacher') {
                const dir = teacherDetailSortDir === 'desc' ? -1 : 1;
                const cmpTeacher = a['Nombre del Docente'].localeCompare(b['Nombre del Docente']) * dir;
                if (cmpTeacher !== 0) return cmpTeacher;
                return a['Rol Asignado'].localeCompare(b['Rol Asignado']);
            }
            const projA = projectsById.get(a.id.split('_')[0]);
            const projB = projectsById.get(b.id.split('_')[0]);
            const cmpDates = compareProjectsByDates(
                projA,
                projB,
                teacherDetailSort,
                teacherDetailSortDir,
                a['Título del Proyecto'],
                b['Título del Proyecto']
            );
            if (cmpDates !== 0) return cmpDates;
            return a['Nombre del Docente'].localeCompare(b['Nombre del Docente']);
        });
    }, [teacherProjectsDetail, projectsById, teacherDetailSort, teacherDetailSortDir, compareProjectsByDates]);

    const handleExport = (data: any[], filename: string) => {
        if (data.length === 0) return;
        const csv = arrayToCsv(data);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        link.setAttribute("href", URL.createObjectURL(blob));
        link.setAttribute("download", `${filename}_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };
    
    const handleFilterChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        const newFilters = { ...filters, [name]: value };
        setFilters(newFilters);
        loadReportData(newFilters);
    };

    const handleClearFilters = () => {
        const resetFilters = {
            title: '',
            programId: '',
            statusId: '',
            formatId: '',
            teacherId: '',
            roleId: '',
            dateFilterField: 'presentationDate' as 'presentationDate' | 'updatedAt',
            startDate: '',
            endDate: '',
        };
        setFilters(resetFilters);
        setSortField('presentationDate');
        setSortDirection('desc');
        setTeacherDetailSort('teacher');
        setTeacherDetailSortDir('asc');
        loadReportData(resetFilters);
    };

    const showRelatedInfo = (type: 'project' | 'teacher' | 'program' | 'student', id: string, title: string) => {
        setDetailModal({ type, id, title });
    };

    const renderRelatedInfo = () => {
        if (!detailModal) return null;

        const { type, id } = detailModal;

        if (type === 'project') {
            const project = allProjects.find(p => p.id === id);
            if (!project) return <p>Proyecto no encontrado.</p>;
            const projectStudentLinks = allProjectStudents.filter(ps => ps.projectId === id);
            const projectStudents = projectStudentLinks
                .map(link => {
                    const st = allStudents.find(s => s.id === link.studentId);
                    return st ? { student: st, programId: link.programId || st.programId } : null;
                })
                .filter((item): item is { student: Student; programId: string } => !!item);
            const projectTeachers = allProjectTeachers.filter(rel => rel.projectId === id);
            const status = allStatuses.find(s => s.id === project.statusId)?.name || 'N/A';
            const format = allFormats.find(f => f.id === project.formatId)?.name || 'N/A';
            const program = allPrograms.find(p => p.id === project.programId)?.name || 'N/A';

            return (
                <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="bg-gray-50 p-4 rounded-2xl">
                            <p className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1">Estado</p>
                            <p className="text-sm font-bold text-uninunez-onix">{status}</p>
                        </div>
                        <div className="bg-gray-50 p-4 rounded-2xl">
                            <p className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1">Formato</p>
                            <p className="text-sm font-bold text-uninunez-onix">{format}</p>
                        </div>
                        <div className="bg-gray-50 p-4 rounded-2xl">
                            <p className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1">Fecha de Radicación</p>
                            <p className="text-sm font-bold text-uninunez-onix">{project.presentationDate || 'Sin fecha'}</p>
                        </div>
                        <div className="bg-gray-50 p-4 rounded-2xl">
                            <p className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1">Última Actualización</p>
                            <p className="text-sm font-bold text-uninunez-teal">{formatUpdatedAtDisplay(project.updatedAt, project.presentationDate)}</p>
                        </div>
                        <div className="bg-gray-50 p-4 rounded-2xl col-span-2">
                            <p className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1">Programa Principal</p>
                            <p className="text-sm font-bold text-uninunez-teal">{program}</p>
                        </div>
                    </div>

                    <div>
                        <h4 className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-3 ml-1">Estudiantes Vinculados</h4>
                        <div className="space-y-2">
                            {projectStudents.map(({ student: s, programId: progId }) => (
                                <div key={s.id} className="flex justify-between items-center bg-white p-3 rounded-xl border border-gray-100 shadow-sm">
                                    <span className="text-sm font-bold text-uninunez-onix">{s.name}</span>
                                    <span className="text-[10px] font-black text-uninunez-teal uppercase">{allPrograms.find(p => p.id === progId)?.name}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <h4 className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-3 ml-1">Equipo de Docentes</h4>
                        <div className="space-y-2">
                            {projectTeachers.map(rel => {
                                const t = allTeachers.find(teach => teach.id === rel.teacherId);
                                const r = allRoles.find(role => role.id === rel.roleId);
                                return (
                                    <div key={rel.id} className="flex justify-between items-center bg-white p-3 rounded-xl border border-gray-100 shadow-sm">
                                        <span className="text-sm font-bold text-uninunez-onix">{t?.name}</span>
                                        <span className="text-[10px] font-black text-uninunez-orange uppercase">{r?.name}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className="bg-uninunez-teal/5 p-5 rounded-2xl border border-uninunez-teal/10">
                        <h4 className="text-[10px] font-black text-uninunez-teal uppercase tracking-widest mb-3">Calificaciones</h4>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <p className="text-[9px] font-bold text-uninunez-ash uppercase mb-1">Evaluador 1</p>
                                <p className="text-xs font-black">Escrito: {formatGradeValue(project.writtenGradeReviewer1)} | Sust: {formatGradeValue(project.presentationGradeReviewer1)}</p>
                            </div>
                            <div>
                                <p className="text-[9px] font-bold text-uninunez-ash uppercase mb-1">Evaluador 2</p>
                                <p className="text-xs font-black">Escrito: {formatGradeValue(project.writtenGradeReviewer2)} | Sust: {formatGradeValue(project.presentationGradeReviewer2)}</p>
                            </div>
                            <div className="col-span-2 pt-2 border-t border-uninunez-teal/20">
                                <p className="text-[10px] font-black text-uninunez-teal uppercase">Nota Final: {formatGradeValue(computeEffectiveFinalGrade(parseGradeValue(project.writtenGradeReviewer1), parseGradeValue(project.presentationGradeReviewer1), parseGradeValue(project.writtenGradeReviewer2), parseGradeValue(project.presentationGradeReviewer2), parseGradeValue(project.finalGrade)))}</p>
                            </div>
                        </div>
                    </div>

                    {/* HISTORIAL Y LÍNEA DE TIEMPO DE AVANCES */}
                    <div className="bg-white p-5 rounded-2xl border border-gray-200">
                        <h4 className="text-[10px] font-black text-uninunez-onix uppercase tracking-widest mb-4">Línea de Tiempo de Avances (Formatos)</h4>
                        {(() => {
                            const combined = [...selectedProjectHistory];
                            if (project) {
                                const hasCurrentInHistory = combined.some(h => h.formatId === project.formatId);
                                if (!hasCurrentInHistory) {
                                    combined.push({
                                        id: 'current_active',
                                        projectId: project.id,
                                        formatId: project.formatId,
                                        statusId: project.statusId,
                                        presentationDate: project.presentationDate,
                                        filesUrl: project.filesUrl || '',
                                        writtenGradeReviewer1: project.writtenGradeReviewer1,
                                        presentationGradeReviewer1: project.presentationGradeReviewer1,
                                        writtenGradeReviewer2: project.writtenGradeReviewer2,
                                        presentationGradeReviewer2: project.presentationGradeReviewer2,
                                        finalGrade: project.finalGrade,
                                        createdAt: new Date().toISOString()
                                    });
                                }
                            }
                            const projectHistoryTimeline = combined.sort((a, b) => new Date(a.presentationDate).getTime() - new Date(b.presentationDate).getTime());

                            if (projectHistoryTimeline.length === 0) {
                                return <p className="text-xs text-uninunez-ash italic font-medium py-2">Ningún registro de avance previo en el historial.</p>;
                            }

                            return (
                                <div className="relative pl-6 border-l border-uninunez-orange/30 space-y-5">
                                    {projectHistoryTimeline.map((entry, idx) => {
                                        const entryFormat = allFormats.find(f => f.id === entry.formatId)?.name || 'N/A';
                                        const entryStatus = allStatuses.find(s => s.id === entry.statusId)?.name || 'N/A';
                                        const isApproved = entryStatus.toLowerCase().includes('aprobado');
                                        const isRejected = entryStatus.toLowerCase().includes('rechazado');

                                        return (
                                            <div key={entry.id} className="relative animate-fadeIn">
                                                {/* Circulo de Conexión de Línea */}
                                                <div className="absolute -left-[31px] top-1 w-[11px] h-[11px] rounded-full bg-uninunez-orange border-2 border-white ring-2 ring-uninunez-orange/20"></div>
                                                
                                                <div className="bg-gray-50 border border-gray-100 p-3.5 rounded-xl space-y-1.5 shadow-sm">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="text-[9px] font-black font-mono text-uninunez-ash">{entry.presentationDate || 'S/D'}</span>
                                                        <span className={`px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider ${
                                                            isApproved ? 'bg-green-100 text-green-800' :
                                                            isRejected ? 'bg-red-100 text-red-800' :
                                                            'bg-amber-100 text-amber-800'
                                                        }`}>
                                                            {entryStatus}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs font-bold text-uninunez-onix">
                                                        {entryFormat}
                                                        {entry.id === 'current_active' && (
                                                            <span className="ml-2 text-[8px] font-black text-uninunez-orange uppercase bg-uninunez-orange/10 px-1.5 py-0.5 rounded">Estado Activo</span>
                                                        )}
                                                    </p>
                                                    
                                                    {entry.filesUrl && (
                                                        <div className="pt-0.5">
                                                            <a 
                                                                href={entry.filesUrl} 
                                                                target="_blank" 
                                                                rel="referrerPolicy='no-referrer' noopener noreferrer" 
                                                                className="inline-flex items-center gap-1 text-[9px] font-black text-uninunez-teal hover:underline uppercase tracking-wider"
                                                            >
                                                                📂 Ver Archivos de esta Entrega
                                                            </a>
                                                        </div>
                                                    )}

                                                    {entry.finalGrade !== null && entry.finalGrade !== undefined && (
                                                        <div className="pt-1.5 border-t border-gray-100 text-[9px]">
                                                            <span className="font-bold text-uninunez-ash uppercase">Nota Evaluada:</span> <span className="font-black text-uninunez-orange">{entry.finalGrade.toFixed(2)}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })()}
                    </div>
                </div>
            );
        }

        if (type === 'teacher') {
            const teacherProjects = allProjectTeachers.filter(rel => rel.teacherId === id);
            return (
                <div className="space-y-4">
                    <p className="text-sm text-uninunez-ash mb-4">Proyectos en los que participa este docente:</p>
                    {teacherProjects.length > 0 ? teacherProjects.map(rel => {
                        const p = allProjects.find(proj => proj.id === rel.projectId);
                        const r = allRoles.find(role => role.id === rel.roleId);
                        return (
                            <div key={rel.id} className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm hover:border-uninunez-teal transition-all">
                                {p?.filesUrl && p.filesUrl !== 'Sin enlace' ? (
                                    <a href={p.filesUrl} target="_blank" rel="noopener noreferrer" className="block text-sm font-bold text-uninunez-onix hover:text-uninunez-teal hover:underline mb-1">
                                        {p?.title}
                                    </a>
                                ) : (
                                    <p className="text-sm font-bold text-uninunez-onix mb-1">{p?.title}</p>
                                )}
                                <div className="flex justify-between items-center">
                                    <span className="text-[10px] font-black text-uninunez-orange uppercase">{r?.name}</span>
                                    <span className="text-[10px] font-black text-uninunez-teal uppercase">{allStatuses.find(s => s.id === p?.statusId)?.name}</span>
                                </div>
                            </div>
                        );
                    }) : <p className="text-center py-10 italic text-gray-400">No hay proyectos asociados.</p>}
                </div>
            );
        }

        if (type === 'program') {
            const projectsInProgram = allProjects.filter(p => p.programId === id);
            const studentsInProgram = allStudents.filter(s => s.programId === id);
            return (
                <div className="space-y-6">
                    <div>
                        <h4 className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-3 ml-1">Proyectos del Programa ({projectsInProgram.length})</h4>
                        <div className="space-y-2">
                            {projectsInProgram.map(p => (
                                <div key={p.id} className="bg-white p-3 rounded-xl border border-gray-100 shadow-sm">
                                    {p.filesUrl && p.filesUrl !== 'Sin enlace' ? (
                                        <a href={p.filesUrl} target="_blank" rel="noopener noreferrer" className="block text-xs font-bold text-uninunez-onix hover:text-uninunez-teal hover:underline mb-1">
                                            {p.title}
                                        </a>
                                    ) : (
                                        <p className="text-xs font-bold text-uninunez-onix mb-1">{p.title}</p>
                                    )}
                                    <p className="text-[9px] font-black text-uninunez-teal uppercase mt-1">{allStatuses.find(s => s.id === p.statusId)?.name}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div>
                        <h4 className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-3 ml-1">Estudiantes del Programa ({studentsInProgram.length})</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {studentsInProgram.map(s => {
                                const studentLinkCount = allProjectStudents.filter(ps => ps.studentId === s.id).length;
                                return (
                                    <div key={s.id} className="bg-gray-50 p-3 rounded-xl border border-gray-100">
                                        <p className="text-xs font-bold text-uninunez-onix">{s.name}</p>
                                        <p className="text-[9px] font-medium text-uninunez-ash">
                                            {studentLinkCount > 1
                                                ? `VINCULADO (${studentLinkCount} PROYECTOS)`
                                                : studentLinkCount === 1
                                                    ? 'VINCULADO'
                                                    : 'SIN PROYECTO'}
                                        </p>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            );
        }

        if (type === 'student') {
            const student = allStudents.find(s => s.id === id);
            const studentLinks = allProjectStudents.filter(ps => ps.studentId === id);
            const studentProjects = studentLinks
                .map(link => {
                    const proj = allProjects.find(p => p.id === link.projectId);
                    return proj ? { project: proj, programId: link.programId || student?.programId || proj.programId } : null;
                })
                .filter((item): item is { project: Project; programId: string } => !!item)
                .sort((a, b) => getDateSortMs(b.project.presentationDate) - getDateSortMs(a.project.presentationDate));

            return (
                <div className="space-y-4">
                    <div className="bg-gray-50 p-4 rounded-2xl">
                        <p className="text-[10px] font-black text-uninunez-ash uppercase tracking-widest mb-1">Programa Actual</p>
                        <p className="text-sm font-bold text-uninunez-onix">{allPrograms.find(p => p.id === student?.programId)?.name || 'N/A'}</p>
                    </div>
                    {studentProjects.length > 0 ? (
                        <div className="space-y-3">
                            <p className="text-[10px] font-black text-uninunez-teal uppercase ml-1">
                                {studentProjects.length === 1 ? 'Proyecto Vinculado' : `Proyectos Vinculados (${studentProjects.length})`}
                            </p>
                            {studentProjects.map(({ project, programId }) => (
                                <div key={project.id} className="bg-uninunez-teal/5 p-5 rounded-2xl border border-uninunez-teal/10 space-y-2">
                                    {project.filesUrl && project.filesUrl !== 'Sin enlace' ? (
                                        <a href={project.filesUrl} target="_blank" rel="noopener noreferrer" className="block text-sm font-bold text-uninunez-onix hover:text-uninunez-teal hover:underline">
                                            {project.title}
                                        </a>
                                    ) : (
                                        <p className="text-sm font-bold text-uninunez-onix">{project.title}</p>
                                    )}
                                    <div className="flex flex-wrap justify-between items-center gap-2 text-[10px] font-black uppercase">
                                        <span className="text-uninunez-teal">{allPrograms.find(p => p.id === programId)?.name || 'N/A'}</span>
                                        <span className="text-uninunez-ash">Radicación: {project.presentationDate || 'Sin fecha'}</span>
                                    </div>
                                    <div className="flex justify-between items-center pt-1 border-t border-uninunez-teal/10">
                                        <span className="text-[10px] font-black text-uninunez-ash uppercase">Estado: {allStatuses.find(s => s.id === project.statusId)?.name}</span>
                                        <span className="text-[10px] font-black text-uninunez-orange uppercase">Nota: {project.finalGrade?.toFixed(2) || '0.00'}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-center py-10 italic text-gray-400 bg-gray-50 rounded-2xl">Este estudiante no tiene un proyecto vinculado actualmente.</p>
                    )}
                </div>
            );
        }

        return null;
    };

    return (
        <div className="space-y-8 max-w-7xl mx-auto px-2 md:px-0 animate-fadeIn">
            <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-black text-uninunez-onix font-display uppercase tracking-tight">
                            {isPublicView ? 'Banco de Proyectos' : 'Analítica Académica'}
                        </h1>
                        <p className="mt-2 text-uninunez-ash font-medium">Consolidado institucional para el seguimiento de trabajos de grado.</p>
                    </div>
                </div>
            </div>

            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 md:p-8">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                    <div>
                        <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-2 ml-1">Título / Clave</label>
                        <input type="text" name="title" value={filters.title} onChange={handleFilterChange} className="block w-full border border-gray-200 rounded-xl py-2.5 px-4 text-sm font-bold bg-gray-50 focus:ring-uninunez-orange outline-none" />
                    </div>
                    <div>
                        <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-2 ml-1">Programa Académico</label>
                        <select name="programId" value={filters.programId} onChange={handleFilterChange} className="block w-full border border-gray-200 rounded-xl py-2.5 px-4 text-sm font-bold bg-gray-50 outline-none">
                            <option value="">TODOS LOS PROGRAMAS</option>
                            {allPrograms.map(p => <option key={p.id} value={p.id}>{p.name.toUpperCase()}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-2 ml-1">Estado de Avance</label>
                        <select name="statusId" value={filters.statusId} onChange={handleFilterChange} className="block w-full border border-gray-200 rounded-xl py-2.5 px-4 text-sm font-bold bg-gray-50 outline-none">
                            <option value="">TODOS LOS ESTADOS</option>
                            {allStatuses.map(s => <option key={s.id} value={s.id}>{s.name.toUpperCase()}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-2 ml-1">Formato de Trabajo</label>
                        <select name="formatId" value={filters.formatId} onChange={handleFilterChange} className="block w-full border border-gray-200 rounded-xl py-2.5 px-4 text-sm font-bold bg-gray-50 outline-none">
                            <option value="">TODOS LOS FORMATOS</option>
                            {allFormats.map(f => <option key={f.id} value={f.id}>{f.name.toUpperCase()}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-2 ml-1">Docente Responsable</label>
                        <select name="teacherId" value={filters.teacherId} onChange={handleFilterChange} className="block w-full border border-gray-200 rounded-xl py-2.5 px-4 text-sm font-bold bg-gray-50 outline-none">
                            <option value="">TODOS LOS DOCENTES</option>
                            {allTeachers.map(t => <option key={t.id} value={t.id}>{t.name.toUpperCase()}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-2 ml-1">Rol del Docente</label>
                        <select name="roleId" value={filters.roleId} onChange={handleFilterChange} className="block w-full border border-gray-200 rounded-xl py-2.5 px-4 text-sm font-bold bg-gray-50 outline-none">
                            <option value="">TODOS LOS ROLES</option>
                            {allRoles.map(r => <option key={r.id} value={r.id}>{r.name.toUpperCase()}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-2 ml-1">Filtrar Fechas Por</label>
                        <select name="dateFilterField" value={filters.dateFilterField} onChange={handleFilterChange} className="block w-full border border-gray-200 rounded-xl py-2.5 px-4 text-sm font-bold bg-gray-50 outline-none h-[46px]">
                            <option value="presentationDate">FECHA DE RADICACIÓN</option>
                            <option value="updatedAt">ÚLTIMA ACTUALIZACIÓN</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-2 ml-1">
                            Fecha Desde ({filters.dateFilterField === 'updatedAt' ? 'Actualización' : 'Radicación'})
                        </label>
                        <input type="date" name="startDate" value={filters.startDate || ''} onChange={handleFilterChange} className="block w-full border border-gray-200 rounded-xl py-2.5 px-4 text-sm font-bold bg-gray-50 focus:ring-uninunez-orange outline-none h-[46px]" />
                    </div>
                    <div>
                        <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-2 ml-1">
                            Fecha Hasta ({filters.dateFilterField === 'updatedAt' ? 'Actualización' : 'Radicación'})
                        </label>
                        <input type="date" name="endDate" value={filters.endDate || ''} onChange={handleFilterChange} className="block w-full border border-gray-200 rounded-xl py-2.5 px-4 text-sm font-bold bg-gray-50 focus:ring-uninunez-orange outline-none h-[46px]" />
                    </div>
                    <div>
                        <label className="block text-[9px] font-black text-uninunez-ash uppercase tracking-widest mb-2 ml-1">Ordenar Listados Por</label>
                        <select
                            value={`${sortField}_${sortDirection}`}
                            onChange={(e) => {
                                const [field, dir] = e.target.value.split('_') as ['presentationDate' | 'updatedAt', 'desc' | 'asc'];
                                setSortField(field);
                                setSortDirection(dir);
                                setTeacherDetailSort(field);
                                setTeacherDetailSortDir(dir);
                            }}
                            className="block w-full border border-gray-200 rounded-xl py-2.5 px-4 text-sm font-bold bg-gray-50 outline-none h-[46px]"
                        >
                            <option value="presentationDate_desc">RADICACIÓN (MÁS RECIENTES)</option>
                            <option value="presentationDate_asc">RADICACIÓN (MÁS ANTIGUOS)</option>
                            <option value="updatedAt_desc">ÚLT. ACTUALIZACIÓN (MÁS RECIENTES)</option>
                            <option value="updatedAt_asc">ÚLT. ACTUALIZACIÓN (MÁS ANTIGUOS)</option>
                        </select>
                    </div>
                </div>
                <div className="flex justify-end items-center gap-4 mt-10 pt-6 border-t border-gray-100">
                    <button onClick={handleClearFilters} className="text-[10px] font-black text-gray-400 hover:text-uninunez-onix px-4 uppercase tracking-[0.2em] transition-colors">Limpiar Filtros</button>
                    <button onClick={() => loadReportData(filters)} className="bg-uninunez-onix text-white px-10 py-3 rounded-xl text-[10px] font-black shadow-xl hover:bg-black transition-all uppercase tracking-[0.2em]">Ejecutar Análisis</button>
                </div>
            </div>

            {/* Elegant Submenu Tab Selector */}
            <div className="bg-white p-3 rounded-2xl shadow-sm border border-gray-100 flex gap-2 overflow-x-auto scrollbar-none md:flex-wrap lg:flex-nowrap">
                {[
                    { id: 'visual', label: 'Estadísticas y KPIs', icon: (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M11 3.055A9.003 9.003 0 1020.945 13H11V3.055z" strokeWidth="2.5" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" strokeWidth="2.5" />
                        </svg>
                    )},
                    { id: 'projects', label: 'Matriz de Seguimiento', icon: (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                        </svg>
                    )},
                    { id: 'graded-projects', label: 'Proyectos Calificados', icon: (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                    )},
                    { id: 'teachers-roles', label: 'Proyectos a Cargo', icon: (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                        </svg>
                    )},
                    { id: 'programs', label: 'Resumen por Programa', icon: (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                        </svg>
                    )},
                    { id: 'workload', label: 'Carga Académica', icon: (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                        </svg>
                    )},
                    { id: 'unassigned', label: 'Estudiantes sin Asignar', icon: (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                        </svg>
                    )}
                ].map(tab => {
                    const isActive = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            onClick={() => {
                                setActiveTab(tab.id as any);
                                // Forzar el recalculo de gráficos pasandole tiempo de react con timeout
                                setTimeout(() => {
                                    window.dispatchEvent(new Event('resize'));
                                }, 50);
                            }}
                            className={`flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 whitespace-nowrap ${
                                isActive 
                                ? 'bg-uninunez-teal text-white shadow-md shadow-uninunez-teal/20' 
                                : 'bg-gray-50 text-uninunez-ash hover:bg-gray-100 hover:text-uninunez-onix'
                            }`}
                        >
                            {tab.icon}
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {/* TAB: VISUALIZACIONES & KPIS */}
            {activeTab === 'visual' && (
                <div className="space-y-8 animate-fadeIn">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                        <KpiCard 
                            title="Total Proyectos" 
                            value={kpis.totalProjects} 
                            icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>}
                            color="bg-uninunez-orange"
                        />
                        <KpiCard 
                            title="Docentes Vinculados" 
                            value={kpis.totalTeachers} 
                            icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>}
                            color="bg-uninunez-teal"
                        />
                        <KpiCard 
                            title="Estudiantes Activos" 
                            value={kpis.totalStudents} 
                            icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 14l9-5-9-5-9 5 9 5z" /><path d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 14l9-5-9-5-9 5 9 5zm0 0l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14zm-4 6v-7.5l4-2.222" /></svg>}
                            color="bg-uninunez-jade"
                        />
                        <KpiCard 
                            title="Programas Académicos" 
                            value={kpis.totalPrograms} 
                            icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>}
                            color="bg-uninunez-onix"
                        />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
                        {projectStatusChartData && <ChartCard title="Distribución por Estado" type="pie" data={projectStatusChartData} />}
                        {projectsPerProgramChartData && <ChartCard title="Proyectos por Programa" type="pie" data={projectsPerProgramChartData} />}
                        {studentAssignmentChartData && <ChartCard title="Estatus de Integración" type="doughnut" data={studentAssignmentChartData} />}
                        {studentsPerProgramChartData && <ChartCard title="Población por Programa" type="pie" data={studentsPerProgramChartData} />}
                    </div>
                </div>
            )}

            {/* TAB: MATRIZ DE SEGUIMIENTO */}
            {activeTab === 'projects' && (
                <div className="space-y-6 animate-fadeIn">
                    <ReportTableCard 
                        title="Matriz de Seguimiento de Proyectos" 
                        description="Visión consolidada con estados, formatos, fechas de radicación, última actualización y roles docentes asignados."
                        onExport={() => handleExport(sortedProjectStatus, 'seguimiento_proyectos_curn')}
                        hasData={sortedProjectStatus.length > 0}
                        showExport={!isPublicView}
                        headerActions={
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest mr-1">Ordenar:</span>
                                <button
                                    type="button"
                                    onClick={() => handleToggleProjectSort('presentationDate')}
                                    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1 cursor-pointer ${
                                        sortField === 'presentationDate'
                                            ? 'bg-uninunez-orange/10 text-uninunez-orange border-uninunez-orange/30'
                                            : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-uninunez-onix'
                                    }`}
                                >
                                    <span>Radicación</span>
                                    {sortField === 'presentationDate' && <span>{sortDirection === 'desc' ? '↓' : '↑'}</span>}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleToggleProjectSort('updatedAt')}
                                    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1 cursor-pointer ${
                                        sortField === 'updatedAt'
                                            ? 'bg-uninunez-teal/10 text-uninunez-teal border-uninunez-teal/30'
                                            : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-uninunez-onix'
                                    }`}
                                >
                                    <span>Últ. Actualización</span>
                                    {sortField === 'updatedAt' && <span>{sortDirection === 'desc' ? '↓' : '↑'}</span>}
                                </button>
                            </div>
                        }
                    >
                        <table className="w-full text-left">
                            <thead className="bg-gray-50/80 border-b border-gray-100">
                                <tr>
                                    {sortedProjectStatus.length > 0 && Object.keys(sortedProjectStatus[0]).filter(k => k !== 'id').map(key => (
                                        <th key={key} className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{key}</th>
                                    ))}
                                    <th className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {sortedProjectStatus.map((row, index) => (
                                    <tr key={index} className="hover:bg-uninunez-teal/5 transition-colors group">
                                        {Object.entries(row).filter(([k]) => k !== 'id').map(([key, val], i) => {
                                            if (key === 'Título del Proyecto' && row['Enlace a Archivos'] && row['Enlace a Archivos'] !== 'Sin enlace') {
                                                return (
                                                    <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                                        <a href={String(row['Enlace a Archivos'])} target="_blank" rel="noopener noreferrer" className="text-uninunez-teal font-bold hover:underline">
                                                            {String(val)}
                                                        </a>
                                                    </td>
                                                );
                                            }
                                            if (key === 'Última Actualización') {
                                                return (
                                                    <td key={i} className={`px-6 py-5 text-[11px] leading-tight whitespace-nowrap font-bold ${sortField === 'updatedAt' ? 'text-uninunez-teal' : 'text-uninunez-ash'}`}>
                                                        {String(val)}
                                                    </td>
                                                );
                                            }
                                            return (
                                                <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                                    {key === 'Enlace a Archivos' && val !== 'Sin enlace' ? (
                                                        <a href={String(val)} target="_blank" rel="noopener noreferrer" className="text-uninunez-teal font-black hover:underline">VER ARCHIVOS</a>
                                                    ) : (
                                                        String(val)
                                                    )}
                                                </td>
                                            );
                                        })}
                                        <td className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                            <button onClick={() => showRelatedInfo('project', row.id, row['Título del Proyecto'])} className="text-uninunez-teal font-black hover:underline text-[9px] uppercase tracking-widest">Ver Relacionados</button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </ReportTableCard>
                </div>
            )}

            {/* TAB: PROYECTOS CALIFICADOS */}
            {activeTab === 'graded-projects' && (
                <div className="space-y-6 animate-fadeIn">
                    <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl p-5 text-xs font-bold leading-relaxed shadow-sm flex items-start gap-3">
                        <svg className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                        <div>
                            <span className="font-extrabold text-uninunez-orange uppercase tracking-wide block mb-1">Nota Importante para Revisores / Evaluadores:</span>
                            Se muestran todos los proyectos que tengan al menos una calificación registrada (parcial o completa) en cualquier formato evaluado, incluyendo el promedio parcial cuando falten notas por registrar.
                        </div>
                    </div>

                    <ReportTableCard 
                        title="Proyectos Calificados" 
                        description="Trabajos de grado que cuentan con al menos una calificación registrada (completa o parcial), incluyendo el desglose por jurado, el promedio y la fecha de última actualización."
                        onExport={() => handleExport(sortedGradedProjects, 'proyectos_calificados')}
                        hasData={sortedGradedProjects.length > 0}
                        showExport={!isPublicView}
                        headerActions={
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest mr-1">Ordenar:</span>
                                <button
                                    type="button"
                                    onClick={() => handleToggleProjectSort('presentationDate')}
                                    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1 cursor-pointer ${
                                        sortField === 'presentationDate'
                                            ? 'bg-uninunez-orange/10 text-uninunez-orange border-uninunez-orange/30'
                                            : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-uninunez-onix'
                                    }`}
                                >
                                    <span>Radicación</span>
                                    {sortField === 'presentationDate' && <span>{sortDirection === 'desc' ? '↓' : '↑'}</span>}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleToggleProjectSort('updatedAt')}
                                    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1 cursor-pointer ${
                                        sortField === 'updatedAt'
                                            ? 'bg-uninunez-teal/10 text-uninunez-teal border-uninunez-teal/30'
                                            : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-uninunez-onix'
                                    }`}
                                >
                                    <span>Últ. Actualización</span>
                                    {sortField === 'updatedAt' && <span>{sortDirection === 'desc' ? '↓' : '↑'}</span>}
                                </button>
                            </div>
                        }
                    >
                        <table className="w-full text-left">
                            <thead className="bg-gray-50/80 border-b border-gray-100">
                                <tr>
                                    {sortedGradedProjects.length > 0 && Object.keys(sortedGradedProjects[0]).filter(k => k !== 'id').map(key => (
                                        <th key={key} className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{key}</th>
                                    ))}
                                    <th className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {sortedGradedProjects.map((row, index) => {
                                    const originalProject = allProjects.find(p => p.id === row.id);
                                    return (
                                        <tr key={index} className="hover:bg-uninunez-teal/5 transition-colors group">
                                            {Object.entries(row).filter(([k]) => k !== 'id').map(([key, val], i) => {
                                                if (key === 'Título del Proyecto' && originalProject?.filesUrl && originalProject.filesUrl !== 'Sin enlace') {
                                                    return (
                                                        <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                                            <a href={originalProject.filesUrl} target="_blank" rel="noopener noreferrer" className="text-uninunez-teal font-bold hover:underline">
                                                                {String(val)}
                                                            </a>
                                                        </td>
                                                    );
                                                }
                                                if (key === 'Nota Final') {
                                                    const scoreNum = parseFloat(String(val));
                                                    const isMissing = Number.isNaN(scoreNum);
                                                    const isLow = !isMissing && scoreNum < 3.0;
                                                    return (
                                                        <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash whitespace-nowrap">
                                                            <span className={`px-2.5 py-1 text-xs font-black rounded-lg ${isMissing ? 'bg-gray-100 text-gray-500' : isLow ? 'bg-red-50 text-red-600' : 'bg-jade/10 text-uninunez-jade'}`}>
                                                                {String(val)}
                                                            </span>
                                                        </td>
                                                    );
                                                }
                                                if (key === 'Estado de Calificación') {
                                                    const isComplete = String(val).startsWith('Completa');
                                                    return (
                                                        <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash whitespace-nowrap">
                                                            <span className={`px-2.5 py-1 text-[10px] font-black rounded-lg uppercase tracking-wider ${isComplete ? 'bg-jade/10 text-uninunez-jade' : 'bg-amber-50 text-amber-700'}`}>
                                                                {String(val)}
                                                            </span>
                                                        </td>
                                                    );
                                                }
                                                if (key === 'Última Actualización') {
                                                    return (
                                                        <td key={i} className={`px-6 py-5 text-[11px] leading-tight whitespace-nowrap font-bold ${sortField === 'updatedAt' ? 'text-uninunez-teal' : 'text-uninunez-ash'}`}>
                                                            {String(val)}
                                                        </td>
                                                    );
                                                }
                                                return (
                                                    <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                                        {String(val)}
                                                    </td>
                                                );
                                            })}
                                            <td className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash whitespace-nowrap">
                                                <button onClick={() => showRelatedInfo('project', row.id, row['Título del Proyecto'])} className="text-uninunez-teal font-black hover:underline text-[9px] uppercase tracking-widest">Ver Relacionados</button>
                                            </td>
                                        </tr>
                                    );
                                })}
                                {sortedGradedProjects.length === 0 && (
                                    <tr>
                                        <td colSpan={12} className="px-6 py-10 text-center text-sm font-medium text-uninunez-ash">
                                            No se encontraron proyectos calificados con los filtros seleccionados.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </ReportTableCard>
                </div>
            )}

            {/* TAB: PROYECTOS A CARGO */}
            {activeTab === 'teachers-roles' && (
                <div className="space-y-6 animate-fadeIn">
                    <ReportTableCard 
                        title="Proyectos a Cargo por Docente y Rol" 
                        description="Relación detallada de proyectos asignados a cada docente (Tutores, Cotutores y Revisores/Evaluadores/Jurados)."
                        onExport={() => handleExport(sortedTeacherProjectsDetail, 'proyectos_a_cargo_docentes')}
                        hasData={sortedTeacherProjectsDetail.length > 0}
                        showExport={!isPublicView}
                        headerActions={
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest mr-1">Ordenar:</span>
                                <button
                                    type="button"
                                    onClick={() => handleToggleTeacherDetailSort('teacher')}
                                    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1 cursor-pointer ${
                                        teacherDetailSort === 'teacher'
                                            ? 'bg-uninunez-onix/10 text-uninunez-onix border-uninunez-onix/30'
                                            : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-uninunez-onix'
                                    }`}
                                >
                                    <span>Docente</span>
                                    {teacherDetailSort === 'teacher' && <span>{teacherDetailSortDir === 'desc' ? '↓' : '↑'}</span>}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleToggleTeacherDetailSort('presentationDate')}
                                    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1 cursor-pointer ${
                                        teacherDetailSort === 'presentationDate'
                                            ? 'bg-uninunez-orange/10 text-uninunez-orange border-uninunez-orange/30'
                                            : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-uninunez-onix'
                                    }`}
                                >
                                    <span>Radicación</span>
                                    {teacherDetailSort === 'presentationDate' && <span>{teacherDetailSortDir === 'desc' ? '↓' : '↑'}</span>}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleToggleTeacherDetailSort('updatedAt')}
                                    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1 cursor-pointer ${
                                        teacherDetailSort === 'updatedAt'
                                            ? 'bg-uninunez-teal/10 text-uninunez-teal border-uninunez-teal/30'
                                            : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-uninunez-onix'
                                    }`}
                                >
                                    <span>Últ. Actualización</span>
                                    {teacherDetailSort === 'updatedAt' && <span>{teacherDetailSortDir === 'desc' ? '↓' : '↑'}</span>}
                                </button>
                            </div>
                        }
                    >
                        <table className="w-full text-left">
                            <thead className="bg-gray-50/80 border-b border-gray-100">
                                <tr>
                                    {sortedTeacherProjectsDetail.length > 0 && Object.keys(sortedTeacherProjectsDetail[0]).filter(k => k !== 'id').map(key => (
                                        <th key={key} className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{key}</th>
                                    ))}
                                    <th className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {sortedTeacherProjectsDetail.map((row, index) => (
                                    <tr key={index} className="hover:bg-uninunez-teal/5 transition-colors group">
                                        {Object.entries(row).filter(([k]) => k !== 'id').map(([key, val], i) => {
                                            if (key === 'Título del Proyecto') {
                                                const projId = row.id.split('_')[0];
                                                const project = allProjects.find(p => p.id === projId);
                                                if (project && project.filesUrl && project.filesUrl !== 'Sin enlace') {
                                                    return (
                                                        <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                                            <a href={project.filesUrl} target="_blank" rel="noopener noreferrer" className="text-uninunez-teal font-bold hover:underline">
                                                                {String(val)}
                                                            </a>
                                                        </td>
                                                    );
                                                }
                                            }
                                            if (key === 'Última Actualización') {
                                                return (
                                                    <td key={i} className={`px-6 py-5 text-[11px] leading-tight whitespace-nowrap font-bold ${teacherDetailSort === 'updatedAt' ? 'text-uninunez-teal' : 'text-uninunez-ash'}`}>
                                                        {String(val)}
                                                    </td>
                                                );
                                            }
                                            return (
                                                <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                                    {String(val)}
                                                </td>
                                            );
                                        })}
                                        <td className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash whitespace-nowrap">
                                            <div className="flex gap-4">
                                                <button 
                                                    onClick={() => showRelatedInfo('project', row.id.split('_')[0], row['Título del Proyecto'])} 
                                                    className="text-uninunez-teal font-black hover:underline text-[9px] uppercase tracking-widest"
                                                >
                                                    Ver Proyecto
                                                </button>
                                                <button 
                                                    onClick={() => showRelatedInfo('teacher', row.id.split('_')[1], row['Nombre del Docente'])} 
                                                    className="text-uninunez-orange font-black hover:underline text-[9px] uppercase tracking-widest"
                                                >
                                                    Ver Docente
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </ReportTableCard>
                </div>
            )}

            {/* TAB: RESUMEN POR PROGRAMA */}
            {activeTab === 'programs' && (
                <div className="space-y-6 animate-fadeIn">
                    <ReportTableCard 
                        title="Resumen de Proyectos por Programa" 
                        description="Consolidado de proyectos y vinculación estudiantil por cada programa académico."
                        onExport={() => handleExport(programSummary, 'resumen_programas')}
                        hasData={programSummary.length > 0}
                    >
                        <table className="w-full text-left">
                            <thead className="bg-gray-50/80 border-b border-gray-100">
                                <tr>
                                    {programSummary.length > 0 && Object.keys(programSummary[0]).filter(k => k !== 'id').map(key => (
                                        <th key={key} className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{key}</th>
                                    ))}
                                    <th className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {programSummary.map((row, index) => (
                                    <tr key={index} className="hover:bg-uninunez-teal/5 transition-colors group">
                                        {Object.entries(row).filter(([k]) => k !== 'id').map(([key, val], i) => (
                                            <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash font-bold">
                                                {val}
                                            </td>
                                        ))}
                                        <td className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                            <button onClick={() => showRelatedInfo('program', row.id, row['Programa'])} className="text-uninunez-teal font-black hover:underline text-[9px] uppercase tracking-widest">Ver Relacionados</button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </ReportTableCard>
                </div>
            )}

            {/* TAB: CARGA ACADÉMICA */}
            {activeTab === 'workload' && (
                <div className="space-y-8 animate-fadeIn">
                    <ChartCard title="Carga Académica (Top 10 Docentes)" type="bar" data={teacherWorkloadChartData} />

                    <ReportTableCard 
                        title="Carga Académica por Docente" 
                        description="Distribución de roles (Director, Co-Director, Evaluador) por docente."
                        onExport={() => handleExport(teacherWorkload, 'carga_docentes')}
                        hasData={teacherWorkload.length > 0}
                    >
                        <table className="w-full text-left">
                            <thead className="bg-gray-50/80 border-b border-gray-100">
                                <tr>
                                    {teacherWorkload.length > 0 && Object.keys(teacherWorkload[0]).filter(k => k !== 'id').map(key => (
                                        <th key={key} className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{key}</th>
                                    ))}
                                    <th className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {teacherWorkload.map((row, index) => (
                                    <tr key={index} className="hover:bg-uninunez-teal/5 transition-colors group">
                                        {Object.entries(row).filter(([k]) => k !== 'id').map(([key, val], i) => (
                                            <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                                {val}
                                            </td>
                                        ))}
                                        <td className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                            <button onClick={() => showRelatedInfo('teacher', row.id, row['Nombre del Docente'])} className="text-uninunez-teal font-black hover:underline text-[9px] uppercase tracking-widest">Ver Relacionados</button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </ReportTableCard>

                    <ReportTableCard 
                        title="Proyectos por Docente y Programa" 
                        description="Desglose detallado de la participación docente por cada programa académico."
                        onExport={() => handleExport(teacherProgramWorkload, 'docentes_por_programa')}
                        hasData={teacherProgramWorkload.length > 0}
                    >
                        <table className="w-full text-left">
                            <thead className="bg-gray-50/80 border-b border-gray-100">
                                <tr>
                                    {teacherProgramWorkload.length > 0 && Object.keys(teacherProgramWorkload[0]).filter(k => k !== 'id').map(key => (
                                        <th key={key} className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{key}</th>
                                    ))}
                                    <th className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {teacherProgramWorkload.map((row, index) => (
                                    <tr key={index} className="hover:bg-uninunez-teal/5 transition-colors group">
                                        {Object.entries(row).filter(([k]) => k !== 'id').map(([key, val], i) => (
                                            <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                                {val}
                                            </td>
                                        ))}
                                        <td className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                            <button onClick={() => showRelatedInfo('teacher', row.id.split('_')[0], row['Docente'])} className="text-uninunez-teal font-black hover:underline text-[9px] uppercase tracking-widest">Ver Relacionados</button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </ReportTableCard>
                </div>
            )}

            {/* TAB: ESTUDIANTES SIN ASIGNAR */}
            {activeTab === 'unassigned' && (
                <div className="space-y-6 animate-fadeIn">
                    <ReportTableCard 
                        title="Estudiantes sin Proyecto Vinculado" 
                        description="Listado de estudiantes que aún no han sido asignados a un trabajo de grado."
                        onExport={() => handleExport(unassignedStudents, 'estudiantes_sin_proyecto')}
                        hasData={unassignedStudents.length > 0}
                    >
                        <table className="w-full text-left">
                            <thead className="bg-gray-50/80 border-b border-gray-100">
                                <tr>
                                    {unassignedStudents.length > 0 && Object.keys(unassignedStudents[0]).filter(k => k !== 'id').map(key => (
                                        <th key={key} className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">{key}</th>
                                    ))}
                                    <th className="px-6 py-5 text-[9px] font-black text-gray-400 uppercase tracking-widest whitespace-nowrap">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {unassignedStudents.map((row, index) => (
                                    <tr key={index} className="hover:bg-uninunez-teal/5 transition-colors group">
                                        {Object.entries(row).filter(([k]) => k !== 'id').map(([key, val], i) => (
                                            <td key={i} className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                                {val}
                                            </td>
                                        ))}
                                        <td className="px-6 py-5 text-[11px] leading-tight text-uninunez-ash">
                                            <button onClick={() => showRelatedInfo('student', row.id, row['Nombre del Estudiante'])} className="text-uninunez-teal font-black hover:underline text-[9px] uppercase tracking-widest">Ver Relacionados</button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </ReportTableCard>
                </div>
            )}

            <Modal 
                isOpen={!!detailModal} 
                onClose={() => setDetailModal(null)} 
                title={detailModal?.title || 'Información Relacionada'}
            >
                {renderRelatedInfo()}
            </Modal>
        </div>
    );
};
