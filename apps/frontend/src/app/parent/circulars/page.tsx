'use client';
import CircularsView from '@/components/CircularsView';
import { FileSpreadsheet } from 'lucide-react';

export default function ParentCircularsPage() {
  return (
    <div className='p-4 max-w-2xl mx-auto'>
      <div className='flex items-center gap-3 mb-5'>
        <FileSpreadsheet size={20} className='text-primary'/>
        <h1 className='text-lg font-bold text-gray-900'>School Circulars</h1>
      </div>
      <CircularsView variant='parent'/>
    </div>
  );
}
