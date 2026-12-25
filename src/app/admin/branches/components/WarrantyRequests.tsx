"use client";

import {
  LoadingOutlined,
  CheckCircleOutlined,
  PhoneOutlined,
  UserOutlined,
  ReloadOutlined,
  ExclamationCircleFilled,
} from "@ant-design/icons";
import { Table, Spin, Alert, Tag, Typography, Pagination, Modal, Button } from "antd";
import { useState, useEffect, useCallback } from "react";

const { Text } = Typography;

const faDateFormatter = new Intl.DateTimeFormat("fa-IR");

function formatDate(dateString: string) {
  try {
    const date = new Date(dateString);
    return faDateFormatter.format(date);
  } catch (error) {
    console.error(error);
    return dateString;
  }
}

interface WarrantyRequest {
  warrantyid: number;
  warrantycode: string;
  startdate: string;
  expirydate: string;
  status: string;
  branch_name: string;
  product_name: string;
  customer_name: string;
  customer_phone: string;
}

interface WarrantyRequestsProps {
  isTabActive?: boolean;
}

async function fetchWarrantyRequests(
  page: number,
  pageSize: number,
  skipCheck: boolean,
  isTabActive: boolean,
  dataFetched: boolean,
  lastFetchTime: number,
  setLoading: React.Dispatch<React.SetStateAction<boolean>>,
  setRequests: React.Dispatch<React.SetStateAction<WarrantyRequest[]>>,
  setPagination: React.Dispatch<
    React.SetStateAction<{ current: number; pageSize: number; total: number; totalPages: number }>
  >,
  setDataFetched: React.Dispatch<React.SetStateAction<boolean>>,
  setLastFetchTime: React.Dispatch<React.SetStateAction<number>>,
  setError: React.Dispatch<React.SetStateAction<string>>
) {
  if (!isTabActive && !skipCheck) return;
  const now = Date.now();
  if (!skipCheck && now - lastFetchTime < 10000 && dataFetched) return;

  try {
    setLoading(true);
    const response = await fetch(`/api/admin/warranty/requests?page=${page}&limit=${pageSize}`);

    if (!response.ok) {
      throw new Error("Failed to fetch warranty requests");
    }

    const data = await response.json();

    setRequests(data.requests);
    setPagination({
      current: data.pagination.currentPage,
      pageSize: data.pagination.pageSize,
      total: data.pagination.totalCount,
      totalPages: data.pagination.totalPages,
    });
    setDataFetched(true);
    setLastFetchTime(now);
    setError("");
  } catch (err: unknown) {
    console.error("[Client] Error fetching warranty requests:", err);
    const error = err as { message?: string };
    setError(error.message || "خطا در دریافت درخواست‌های گارانتی");
  } finally {
    setLoading(false);
  }
}

export default function WarrantyRequests({ isTabActive = true }: WarrantyRequestsProps) {
  const [modal, modalContextHolder] = Modal.useModal();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requests, setRequests] = useState<WarrantyRequest[]>([]);
  const [dataFetched, setDataFetched] = useState(false);
  const [lastFetchTime, setLastFetchTime] = useState<number>(0);
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 10,
    total: 0,
    totalPages: 0,
  });

  const fetchRequests = useCallback(
    async (page: number = 1, pageSize: number = 10, force: boolean = false) => {
      await fetchWarrantyRequests(
        page,
        pageSize,
        force,
        isTabActive,
        dataFetched,
        lastFetchTime,
        setLoading,
        setRequests,
        setPagination,
        setDataFetched,
        setLastFetchTime,
        setError
      );
    },
    [isTabActive, dataFetched, lastFetchTime]
  );

  // Fetch data when the tab becomes active
  useEffect(() => {
    if (isTabActive) {
      fetchRequests(pagination.current, pagination.pageSize, false);
    }
  }, [isTabActive, fetchRequests, pagination]);

  const handleResolveRequest = (warrantyId: number) => {
    modal.confirm({
      title: "حل درخواست گارانتی",
      icon: <ExclamationCircleFilled />,
      content:
        'آیا مطمئن هستید که می‌خواهید این درخواست را حل کنید؟ وضعیت گارانتی بر اساس تاریخ انقضا به "فعال" یا "منقضی شده" تغییر خواهد کرد.',
      okText: "بله، حل شود",
      okType: "primary",
      cancelText: "لغو",
      onOk: async () => {
        setLoading(true);
        try {
          const res = await fetch("/api/admin/warranty/requests", {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              warrantyId,
              action: "resolve",
            }),
          });

          if (!res.ok) {
            console.error("[Client] Error resolving warranty request:", res.statusText);
            return;
          }

          await fetchRequests(pagination.current, pagination.pageSize, true);
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const handlePaginationChange = (page: number, pageSize?: number) => {
    fetchRequests(page, pageSize || pagination.pageSize, true);
  };

  const columns = [
    {
      title: "شعبه",
      dataIndex: "branch_name",
      key: "branch_name",
      className: "font-medium",
    },
    {
      title: "محصول",
      dataIndex: "product_name",
      key: "product_name",
      className: "font-medium",
      render: (text: string) => {
        // Display only the product Type field
        return <span className="text-white">{text}</span>;
      },
    },
    {
      title: "کد گارانتی",
      dataIndex: "warrantycode",
      key: "warrantycode",
      className: "font-medium",
      render: (text: string) => <span className="font-mono text-blue-400">{text}</span>,
    },
    {
      title: "مشتری",
      key: "customer",
      className: "font-medium",
      render: (_: unknown, record: WarrantyRequest) => (
        <div>
          <div className="mb-1 flex items-center">
            <UserOutlined className="ml-1 text-blue-500" />
            <Text className="text-white">{record.customer_name || "نامشخص"}</Text>
          </div>
          {record.customer_phone && (
            <div className="flex items-center">
              <PhoneOutlined className="ml-1 text-green-500" />
              <a
                href={`tel:${record.customer_phone}`}
                className="text-green-500 transition-colors hover:text-green-400"
              >
                {record.customer_phone}
              </a>
            </div>
          )}
        </div>
      ),
    },
    {
      title: "تاریخ شروع",
      dataIndex: "startdate",
      key: "startdate",
      className: "font-medium",
      render: (text: string) => formatDate(text),
    },
    {
      title: "تاریخ انقضا",
      dataIndex: "expirydate",
      key: "expirydate",
      className: "font-medium",
      render: (text: string) => formatDate(text),
    },
    {
      title: "وضعیت",
      key: "status",
      dataIndex: "status",
      className: "font-medium text-center",
      render: () => (
        <Tag color="gold" className="m-0! px-3 py-1 text-center!">
          درخواست بررسی
        </Tag>
      ),
    },
    {
      title: "عملیات",
      key: "actions",
      className: "text-center",
      render: (_: unknown, record: WarrantyRequest) => (
        <Button
          htmlType="button"
          type="primary"
          onClick={() => handleResolveRequest(record.warrantyid)}
          icon={<CheckCircleOutlined />}
          className="border-green-600 bg-green-600 hover:bg-green-700"
        >
          حل درخواست
        </Button>
      ),
    },
  ];

  if (!isTabActive && !dataFetched) {
    return null; // Don't render anything if tab is not active and data hasn't been fetched yet
  }

  return (
    <>
      {modalContextHolder}
      <div className="space-y-4">
        {/* Header with refresh button */}
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">درخواست‌های بررسی گارانتی</h2>
          <Button
            htmlType="button"
            onClick={() => fetchRequests(pagination.current, pagination.pageSize, true)}
            icon={<ReloadOutlined />}
            loading={loading}
            className="bg-blue-600 text-white hover:bg-blue-700"
          >
            بروزرسانی
          </Button>
        </div>

        {error ? (
          <Alert
            message="خطا"
            description={
              <div>
                <p>{error}</p>
                <Button
                  htmlType="button"
                  type="primary"
                  onClick={() => fetchRequests(pagination.current, pagination.pageSize, true)}
                  icon={<ReloadOutlined />}
                  className="mt-4"
                >
                  تلاش مجدد
                </Button>
              </div>
            }
            type="error"
            showIcon
          />
        ) : loading ? (
          <div className="flex items-center justify-center p-8">
            <Spin indicator={<LoadingOutlined style={{ fontSize: 24 }} spin />} />
          </div>
        ) : requests.length === 0 ? (
          <Alert
            message="اطلاعات"
            description="هیچ درخواست بررسی گارانتی موجود نیست"
            type="info"
            showIcon
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table
                columns={columns}
                dataSource={requests}
                pagination={false}
                rowKey="warrantyid"
                scroll={{ x: "max-content" }}
                className="warranty-requests-table [&_.ant-table]:bg-gray-800! [&_.ant-table]:text-white! [&_.ant-table-tbody>tr.ant-table-row:hover>td]:bg-gray-700! [&_.ant-table-tbody>tr>td]:border-gray-700! [&_.ant-table-tbody>tr>td]:transition-colors [&_.ant-table-thead>tr>th]:bg-[#263244]! [&_.ant-table-thead>tr>th]:text-center! [&_.ant-table-thead>tr>th]:font-semibold! [&_.ant-table-thead>tr>th]:text-white!"
                rowClassName={() => "odd:!bg-gray-800 even:!bg-[#263144]"}
              />
            </div>

            {pagination.total > pagination.pageSize && (
              <div className="mt-4 flex justify-center">
                <Pagination
                  current={pagination.current}
                  pageSize={pagination.pageSize}
                  total={pagination.total}
                  onChange={handlePaginationChange}
                  className="custom-pagination [&_.ant-pagination-item-active]:border-blue-600! [&_.ant-pagination-item-active]:bg-blue-600! [&_.ant-pagination-item-active>a]:text-white!"
                  showSizeChanger
                  showQuickJumper
                  pageSizeOptions={["10", "20", "50"]}
                />
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
