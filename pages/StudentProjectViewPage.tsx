
import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../services/database';
import { Student, Project, Status, Teacher, Program } from '../types';
import { ProjectIcon } from '../components/Icons';

interface StudentProjectItem {
    project: Project;
    status: Status | null;
    programName: string;
    directors: Teacher[];
}

export const StudentProjectViewPage: React.FC = () => {
    const { user, logout } = useAuth();
    const [student, setStudent] = useState<Student | null>(null);
    const [projectItems, setProjectItems] = useState<StudentProjectItem[]>([]);

    useEffect(() => {
        const loadViewData = async () => {
            if (!user?.studentId) return;

            const [studentData, allProjects, allStatuses, allProjectTeachers, allTeachers, allRoles, allPrograms] = await Promise.all([
                db.getStudentById(user.studentId),
                db.getProjects(),
                db.getStatuses(),
                db.getProjectTeachers(),
                db.getTeachers(),
                db.getTeacherRoles(),
                db.getPrograms()
            ]);

            setStudent(studentData || null);

            const allProjectStudents = await db.getProjectStudents(studentData ? [studentData] : undefined);
            const linksForStudent = allProjectStudents.filter(ps => ps.studentId === user.studentId);

            const directorRoles = allRoles
                .filter(r => r.name.toLowerCase().includes('director') || r.name.toLowerCase().includes('tutor'))
                .map(r => r.id);

            const resolvedItems: StudentProjectItem[] = linksForStudent
                .map(link => {
                    const proj = allProjects.find(p => p.id === link.projectId);
                    if (!proj) return null;

                    const statusObj = allStatuses.find(s => s.id === proj.statusId) || null;
                    const programObj = allPrograms.find(pr => pr.id === (link.programId || proj.programId || studentData?.programId));
                    const assignedDirectors = allProjectTeachers
                        .filter(pt => pt.projectId === proj.id && directorRoles.includes(pt.roleId))
                        .map(pt => allTeachers.find(t => t.id === pt.teacherId))
                        .filter((t): t is Teacher => !!t);

                    return {
                        project: proj,
                        status: statusObj,
                        programName: programObj?.name || 'N/A',
                        directors: assignedDirectors
                    };
                })
                .filter((item): item is StudentProjectItem => !!item)
                .sort((a, b) => new Date(b.project.presentationDate || 0).getTime() - new Date(a.project.presentationDate || 0).getTime());

            setProjectItems(resolvedItems);
        };
        
        loadViewData();
    }, [user]);

    const currentItem = projectItems[0] || null;
    const historicalItems = projectItems.slice(1);

    return (
        <div className="min-h-screen bg-gray-100 font-sans">
            <header className="flex justify-between items-center p-6 bg-white shadow-sm border-b-2 border-uninunez-orange">
                <div className="flex items-center">
                    <img src="https://axis.uninunez.edu.co/images/uninunez/vm/logoqteal.svg" alt="Logo Uninúñez" className="h-10 mr-4"/>
                    <h1 className="text-lg font-black text-uninunez-onix font-display uppercase tracking-tight">Estado Académico</h1>
                </div>
                <button
                    onClick={logout}
                    className="px-4 py-2 text-[10px] font-black uppercase tracking-widest bg-gray-100 text-uninunez-ash rounded-xl hover:bg-uninunez-orange hover:text-white transition-all shadow-sm"
                >
                    Cerrar Sesión
                </button>
            </header>
            <main className="p-4 md:p-8 animate-fadeIn">
                <div className="max-w-4xl mx-auto bg-white rounded-3xl shadow-xl overflow-hidden border border-gray-100">
                    <div className="p-8 md:p-12 text-center bg-gray-50 border-b border-gray-100">
                        <div className="inline-block p-4 bg-uninunez-teal/10 rounded-full mb-4">
                            <ProjectIcon className="h-10 w-10 text-uninunez-teal" />
                        </div>
                        <h2 className="text-2xl md:text-3xl font-black text-uninunez-onix font-display uppercase">Hola, {student?.name?.split(' ')[0] || 'Estudiante'}</h2>
                        <p className="text-uninunez-ash text-sm font-medium mt-2">Consulta el progreso institucional de tu proyecto de grado.</p>
                    </div>

                    {currentItem ? (
                        <div className="p-8 md:p-12 space-y-10">
                            <div>
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                    <h3 className="text-[10px] font-black text-uninunez-ash uppercase tracking-[0.2em]">Título Radicado</h3>
                                    <span className="text-[10px] font-black text-uninunez-teal uppercase">{currentItem.programName}</span>
                                </div>
                                <p className="text-xl md:text-2xl font-black text-uninunez-onix font-display leading-tight">{currentItem.project.title}</p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                                <div>
                                    <h3 className="text-[10px] font-black text-uninunez-ash uppercase tracking-[0.2em] mb-3">Estado del Proceso</h3>
                                    {currentItem.status && (
                                        <span className="inline-flex items-center px-4 py-2 text-sm font-black rounded-xl bg-uninunez-teal/10 text-uninunez-teal uppercase tracking-widest">
                                            {currentItem.status.name}
                                        </span>
                                    )}
                                </div>
                                <div>
                                    <h3 className="text-[10px] font-black text-uninunez-ash uppercase tracking-[0.2em] mb-3">Dirección Académica</h3>
                                    {currentItem.directors.length > 0 ? (
                                        <ul className="space-y-2">
                                        {currentItem.directors.map(d => (
                                            <li key={d.id} className="text-sm font-bold text-uninunez-onix flex items-center gap-2">
                                                <div className="w-1.5 h-1.5 rounded-full bg-uninunez-orange"></div>
                                                {d.name}
                                            </li>
                                        ))}
                                        </ul>
                                    ) : (
                                         <p className="text-sm text-gray-400 italic">No se han asignado directores todavía.</p>
                                    )}
                                </div>
                            </div>

                            {currentItem.project.filesUrl && (
                                <div className="pt-8 border-t border-gray-100">
                                    <div className="bg-uninunez-teal/5 border-2 border-dashed border-uninunez-teal/20 p-6 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-6">
                                        <div className="text-center md:text-left">
                                            <h4 className="text-sm font-black text-uninunez-teal uppercase">Expediente Digital</h4>
                                            <p className="text-xs text-uninunez-ash font-medium mt-1">Accede a los archivos y documentación cargada en el repositorio.</p>
                                        </div>
                                        <a 
                                            href={currentItem.project.filesUrl} 
                                            target="_blank" 
                                            rel="noopener noreferrer" 
                                            className="bg-uninunez-teal text-white px-8 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg hover:bg-uninunez-tealLight transition-all active:scale-95"
                                        >
                                            Ver Documentación
                                        </a>
                                    </div>
                                </div>
                            )}

                            <div className="bg-gray-50 p-6 rounded-2xl border border-gray-100">
                                <h3 className="text-[10px] font-black text-uninunez-ash uppercase tracking-[0.2em] mb-4">Resumen de Calificaciones</h3>
                                <div className="flex items-end gap-2">
                                    <span className="text-4xl font-black text-uninunez-onix font-display">{currentItem.project.finalGrade?.toFixed(2) || '0.00'}</span>
                                    <span className="text-[10px] font-bold text-gray-400 uppercase mb-1.5">Nota Definitiva</span>
                                </div>
                            </div>

                            {historicalItems.length > 0 && (
                                <div className="pt-8 border-t border-gray-100 space-y-4">
                                    <h3 className="text-[10px] font-black text-uninunez-ash uppercase tracking-[0.2em]">
                                        Historial de Proyectos Previos ({historicalItems.length})
                                    </h3>
                                    <div className="space-y-3">
                                        {historicalItems.map(item => (
                                            <div key={item.project.id} className="bg-gray-50 p-5 rounded-2xl border border-gray-100 space-y-2">
                                                <div className="flex flex-wrap justify-between items-start gap-2">
                                                    <p className="text-sm font-black text-uninunez-onix">{item.project.title}</p>
                                                    <span className="px-2.5 py-1 text-[9px] font-black rounded-lg bg-uninunez-teal/10 text-uninunez-teal uppercase">
                                                        {item.status?.name || 'Registrado'}
                                                    </span>
                                                </div>
                                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold text-uninunez-ash uppercase">
                                                    <span className="text-uninunez-teal">{item.programName}</span>
                                                    <span>Radicación: {item.project.presentationDate || 'Sin fecha'}</span>
                                                    <span className="text-uninunez-orange font-black">
                                                        Nota: {item.project.finalGrade?.toFixed(2) || '---'}
                                                    </span>
                                                </div>
                                                {item.project.filesUrl && (
                                                    <div className="pt-1">
                                                        <a
                                                            href={item.project.filesUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="text-[10px] font-black text-uninunez-teal hover:underline uppercase tracking-wider"
                                                        >
                                                            Ver Documentación →
                                                        </a>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="p-12 text-center">
                            <div className="bg-red-50 p-8 rounded-3xl border border-red-100 inline-block">
                                <p className="text-lg text-red-600 font-bold">Aún no tienes un proyecto de grado vinculado.</p>
                                <p className="text-sm text-red-500 mt-2">Por favor, contacta a tu director de programa para radicar tu propuesta.</p>
                            </div>
                        </div>
                    )}
                </div>
            </main>
        </div>
    );
};
