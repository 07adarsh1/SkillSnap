import React, { useState } from 'react';
import DashboardLayout from './layout/DashboardLayout';
import Overview from './dashboard/Overview';
import ResumeManager from './dashboard/ResumeManager';
import JobMatcher from './dashboard/JobMatcher';
import Analytics from './dashboard/Analytics';
import CareerPathGenerator from './dashboard/CareerPathGenerator';
import HistoryView from './dashboard/HistoryView';

export default function UserDashboard({ user, onClose, initialScanResult }) {
    const [page, setPage] = useState(() => initialScanResult
        ? { tab: 'resumes', report: initialScanResult }
        : { tab: 'overview' });

    function navigate(tab, options = {}) {
        setPage({ tab, ...options });
        window.scrollTo(0, 0);
    }

    function openResume(row) {
        navigate('resumes', row.analysis_result
            ? { report: row, origin: page.tab }
            : { pendingId: row.id });
    }

    function renderContent() {
        const userId = user?.id;
        switch (page.tab) {
            case 'resumes':
                return <ResumeManager key={page.report?.id ?? page.report?.resume_id ?? page.pendingId ?? 'list'}
                    userId={userId} initialScanResult={page.report} startUpload={page.upload}
                    pendingId={page.pendingId} origin={page.origin} onReturn={() => navigate(page.origin)} />;
            case 'jobs':
                return <JobMatcher userId={userId} />;
            case 'analytics':
                return <Analytics userId={userId} />;
            case 'career-path':
                return <CareerPathGenerator />;
            case 'history':
                return <HistoryView userId={userId} onOpenResumes={() => navigate('resumes')} onOpenResume={openResume} />;
            default:
                return <Overview userId={userId} onOpenResume={openResume}
                    onUploadClick={() => navigate('resumes', { upload: true })}
                    onViewHistory={() => navigate('history')} />;
        }
    }

    return (
        <DashboardLayout activeTab={page.tab} setActiveTab={navigate} onLogout={onClose} user={user}>
            {renderContent()}
        </DashboardLayout>
    );
}
